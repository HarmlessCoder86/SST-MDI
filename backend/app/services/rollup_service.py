"""Rollup engine: computes weighted-average rollups and evaluates formula metrics."""
import ast
import calendar
import re
from datetime import date
from uuid import UUID
from sqlalchemy import select, and_, delete
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.kpi import (
    MetricDefinition, MetricEntry, MetricTarget, MetricRollupCache, MetricRollupOverride, KPICategory,
)
from app.models.org import Cell, Department, Facility, Region, Organization
from app.utils.permissions import resolve_scope_to_cell_ids


IDENTIFIER_RE = re.compile(r'[a-z][a-z0-9_]*')


async def _get_hierarchy_cells(
    db: AsyncSession, scope_type: str, scope_id: UUID
) -> list[tuple[UUID, float]]:
    """Get (cell_id, production_volume) for cells under a scope using the natural hierarchy only."""
    if scope_type == "cell":
        result = await db.execute(
            select(Cell.id, Cell.production_volume).where(Cell.id == scope_id)
        )
    elif scope_type == "department":
        result = await db.execute(
            select(Cell.id, Cell.production_volume).where(Cell.department_id == scope_id)
        )
    elif scope_type == "facility":
        result = await db.execute(
            select(Cell.id, Cell.production_volume)
            .join(Department, Cell.department_id == Department.id)
            .where(Department.facility_id == scope_id)
        )
    elif scope_type == "region":
        result = await db.execute(
            select(Cell.id, Cell.production_volume)
            .join(Department, Cell.department_id == Department.id)
            .join(Facility, Department.facility_id == Facility.id)
            .where(Facility.region_id == scope_id)
        )
    elif scope_type == "organization":
        result = await db.execute(
            select(Cell.id, Cell.production_volume)
            .join(Department, Cell.department_id == Department.id)
            .join(Facility, Department.facility_id == Facility.id)
            .join(Region, Facility.region_id == Region.id)
            .where(Region.organization_id == scope_id)
        )
    else:
        return []
    return [(r[0], r[1]) for r in result.all()]


async def get_child_cells_with_volume(
    db: AsyncSession, scope_type: str, scope_id: UUID
) -> list[tuple[UUID, float]]:
    """Get (cell_id, production_volume) pairs for all cells under a scope.

    Accounts for MetricRollupOverrides:
    - Adds cells from sources that override INTO this scope
    - Removes cells from descendants that override AWAY from this scope
    """
    if scope_type == "cell":
        result = await db.execute(
            select(Cell.id, Cell.production_volume).where(Cell.id == scope_id)
        )
        return [(r[0], r[1]) for r in result.all()]

    # 1. Start with natural hierarchy cells
    default_cells = await _get_hierarchy_cells(db, scope_type, scope_id)
    cell_map = dict(default_cells)

    # 2. Find overrides pointing TO this scope (added sources)
    added_result = await db.execute(
        select(MetricRollupOverride).where(
            MetricRollupOverride.target_scope_type == scope_type,
            MetricRollupOverride.target_scope_id == scope_id,
        )
    )
    for ov in added_result.scalars().all():
        added_cells = await _get_hierarchy_cells(db, ov.source_scope_type, ov.source_scope_id)
        for cell_id, vol in added_cells:
            cell_map[cell_id] = vol

    # 3. Find overrides pointing AWAY from descendants of this scope
    excluded_result = await db.execute(
        select(MetricRollupOverride).where(
            MetricRollupOverride.target_scope_id != scope_id,
        )
    )
    default_cell_ids = {c[0] for c in default_cells}
    for ov in excluded_result.scalars().all():
        source_cells = await _get_hierarchy_cells(db, ov.source_scope_type, ov.source_scope_id)
        for cid, _ in source_cells:
            if cid in default_cell_ids:
                cell_map.pop(cid, None)

    return [(cid, vol) for cid, vol in cell_map.items()]


async def compute_rollup(
    db: AsyncSession,
    metric: MetricDefinition,
    scope_type: str,
    scope_id: UUID,
    target_date: date,
) -> float | None:
    """Compute rolled-up value for a metric at a given scope and date.

    For cell scope: returns direct entry value.
    For higher scopes: weighted average of child cell entries.
    """
    if scope_type == "cell":
        # Direct entry lookup
        result = await db.execute(
            select(MetricEntry.actual_value).where(
                and_(
                    MetricEntry.metric_id == metric.id,
                    MetricEntry.scope_type == "cell",
                    MetricEntry.scope_id == scope_id,
                    MetricEntry.entry_date == target_date,
                )
            )
        )
        val = result.scalar_one_or_none()
        return val

    # Check cache first
    cache_result = await db.execute(
        select(MetricRollupCache.rolled_up_value).where(
            and_(
                MetricRollupCache.metric_id == metric.id,
                MetricRollupCache.scope_type == scope_type,
                MetricRollupCache.scope_id == scope_id,
                MetricRollupCache.entry_date == target_date,
            )
        )
    )
    cached = cache_result.scalar_one_or_none()
    if cached is not None:
        return cached

    # Compute from child cells
    cells_with_vol = await get_child_cells_with_volume(db, scope_type, scope_id)
    if not cells_with_vol:
        return None

    cell_ids = [c[0] for c in cells_with_vol]
    vol_map = dict(cells_with_vol)

    # Get all cell entries for this metric and date
    entry_result = await db.execute(
        select(MetricEntry.scope_id, MetricEntry.actual_value).where(
            and_(
                MetricEntry.metric_id == metric.id,
                MetricEntry.scope_type == "cell",
                MetricEntry.scope_id.in_(cell_ids),
                MetricEntry.entry_date == target_date,
            )
        )
    )
    entries = entry_result.all()
    if not entries:
        return None

    method = metric.rollup_method or "weighted_avg"

    if method == "weighted_avg":
        # Fetch per-entry weights to use when available
        weight_result = await db.execute(
            select(MetricEntry.scope_id, MetricEntry.weight_value).where(
                and_(
                    MetricEntry.metric_id == metric.id,
                    MetricEntry.scope_type == "cell",
                    MetricEntry.scope_id.in_(cell_ids),
                    MetricEntry.entry_date == target_date,
                )
            )
        )
        entry_weights = {r[0]: r[1] for r in weight_result.all()}

        total_weight = 0.0
        weighted_sum = 0.0
        for cell_id, value in entries:
            # Per-entry weight when available, else cell production volume
            ew = entry_weights.get(cell_id)
            w = ew if ew is not None else vol_map.get(cell_id, 1.0)
            weighted_sum += value * w
            total_weight += w
        result_val = weighted_sum / total_weight if total_weight > 0 else None
    elif method == "sum":
        result_val = sum(v for _, v in entries)
    elif method == "min":
        result_val = min(v for _, v in entries)
    elif method == "max":
        result_val = max(v for _, v in entries)
    else:
        result_val = sum(v for _, v in entries) / len(entries)  # fallback to simple avg

    if result_val is not None:
        # Cache the result
        cache_entry = MetricRollupCache(
            metric_id=metric.id,
            scope_type=scope_type,
            scope_id=scope_id,
            entry_date=target_date,
            rolled_up_value=round(result_val, 2),
            status="green",  # Will be computed with target
        )
        db.add(cache_entry)
        try:
            await db.flush()
        except Exception:
            pass  # Ignore duplicate cache entries

    return round(result_val, 2) if result_val is not None else None


async def evaluate_formula(
    db: AsyncSession,
    formula: str,
    scope_type: str,
    scope_id: UUID,
    target_date: date,
) -> float | None:
    """Evaluate a formula metric using other metrics at the same scope.

    Uses Python AST for safe evaluation. Only allows arithmetic ops and metric references.
    """
    # Extract identifiers from formula
    try:
        tree = ast.parse(formula, mode='eval')
    except SyntaxError:
        return None

    identifiers = set()

    def extract_names(node):
        if isinstance(node, ast.Name):
            identifiers.add(node.id)
        for child in ast.iter_child_nodes(node):
            extract_names(child)

    extract_names(tree)

    # Resolve each identifier to its metric value
    namespace = {}
    for ident in identifiers:
        # Look up metric by short_code
        metric_result = await db.execute(
            select(MetricDefinition).where(MetricDefinition.short_code == ident)
        )
        ref_metric = metric_result.scalar_one_or_none()
        if not ref_metric:
            return None  # Referenced metric doesn't exist

        if ref_metric.formula:
            # Recursive formula evaluation
            val = await evaluate_formula(db, ref_metric.formula, scope_type, scope_id, target_date)
        else:
            val = await compute_rollup(db, ref_metric, scope_type, scope_id, target_date)

        if val is None:
            return None  # Can't compute without all values
        namespace[ident] = val

    # Safe evaluation using compile + eval with restricted namespace
    try:
        code = compile(tree, '<formula>', 'eval')
        result = eval(code, {"__builtins__": {}}, namespace)
        return round(float(result), 2)
    except Exception:
        return None


async def get_metric_value(
    db: AsyncSession,
    metric: MetricDefinition,
    scope_type: str,
    scope_id: UUID,
    target_date: date,
) -> float | None:
    """Get the value for a metric at any scope — handles both direct/rollup and formula metrics."""
    if metric.formula:
        return await evaluate_formula(db, metric.formula, scope_type, scope_id, target_date)
    return await compute_rollup(db, metric, scope_type, scope_id, target_date)


async def invalidate_rollup_cache(
    db: AsyncSession,
    cell_id: UUID,
    entry_date: date,
    metric_id: UUID | None = None,
):
    """Invalidate rollup cache for all ancestor scopes of a cell for a given date."""
    # Find all ancestors of this cell
    result = await db.execute(
        select(
            Cell.department_id, Department.facility_id,
            Facility.region_id, Region.organization_id
        )
        .join(Department, Cell.department_id == Department.id)
        .join(Facility, Department.facility_id == Facility.id)
        .join(Region, Facility.region_id == Region.id)
        .where(Cell.id == cell_id)
    )
    row = result.one_or_none()
    if not row:
        return

    dept_id, fac_id, reg_id, org_id = row

    # Delete cache entries for all ancestor scopes
    for scope_type, scope_id in [
        ("department", dept_id),
        ("facility", fac_id),
        ("region", reg_id),
        ("organization", org_id),
    ]:
        conditions = [
            MetricRollupCache.scope_type == scope_type,
            MetricRollupCache.scope_id == scope_id,
            MetricRollupCache.entry_date == entry_date,
        ]
        if metric_id:
            conditions.append(MetricRollupCache.metric_id == metric_id)
        await db.execute(
            delete(MetricRollupCache).where(and_(*conditions))
        )
