"""KPI board service: computes board data, status, and rollups.

Now unified — reads from MetricEntry/MetricTarget/MetricDefinition instead of legacy KPIEntry/KPITarget.
"""
import calendar
from datetime import date
from uuid import UUID
from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.kpi import (
    KPICategory, MetricDefinition, MetricTarget, MetricEntry, MetricRollupOverride,
)
from app.models.org import Cell, Department, Facility, Region, Organization
from app.schemas.kpi import (
    KPIBoardResponse, KPIBoardCategory, BoardMetricInfo, KPITargetResponse,
    KPIEntryResponse, KPICategorySummary, CellInfo,
    KPIActionsResponse, KPIActionItem,
    ScopeInfo, ScopeChildInfo, ScopeBoardResponse,
    DataEntryFormResponse, DataEntryMetric,
    BreakdownResponse, BreakdownChild,
)
from app.services.rollup_service import get_child_cells_with_volume


def compute_status(actual: float, target: MetricTarget, metric: MetricDefinition) -> str:
    """Compute green/red status based on metric direction and target value."""
    if metric.direction == "lower_is_better":
        return "green" if actual <= target.target_value else "red"
    else:
        return "green" if actual >= target.target_value else "red"


async def get_board_data(
    db: AsyncSession, cell_id: UUID, year: int, month: int
) -> KPIBoardResponse:
    """Get full SQDP board data for one cell for one month."""
    # Get cell info with hierarchy
    cell_result = await db.execute(
        select(Cell, Department, Facility)
        .join(Department, Cell.department_id == Department.id)
        .join(Facility, Department.facility_id == Facility.id)
        .where(Cell.id == cell_id)
    )
    row = cell_result.one_or_none()
    if not row:
        raise ValueError("Cell not found")
    cell, dept, fac = row

    # Get active categories (visual grouping)
    cat_result = await db.execute(
        select(KPICategory).where(KPICategory.is_active == True).order_by(KPICategory.sort_order)
    )
    categories = cat_result.scalars().all()

    # Get active base metric definitions (no formula) that apply to cells
    metric_result = await db.execute(
        select(MetricDefinition).where(
            and_(
                MetricDefinition.is_active == True,
                MetricDefinition.applies_to_cell == True,
                MetricDefinition.formula.is_(None),
            )
        ).order_by(MetricDefinition.sort_order)
    )
    metrics = metric_result.scalars().all()

    # Group metrics by category (multiple per cat)
    metrics_by_cat: dict[UUID, list[MetricDefinition]] = {}
    for m in metrics:
        metrics_by_cat.setdefault(m.category_id, []).append(m)

    # Get metric targets for this cell
    metric_ids = [m.id for m in metrics]
    target_result = await db.execute(
        select(MetricTarget).where(
            and_(
                MetricTarget.metric_id.in_(metric_ids),
                MetricTarget.scope_type == "cell",
                MetricTarget.scope_id == cell_id,
            )
        )
    )
    targets_by_metric: dict[UUID, MetricTarget] = {t.metric_id: t for t in target_result.scalars().all()}

    # Get metric entries for this month
    month_start = date(year, month, 1)
    month_end = date(year, month, calendar.monthrange(year, month)[1])
    entry_result = await db.execute(
        select(MetricEntry).where(
            and_(
                MetricEntry.metric_id.in_(metric_ids),
                MetricEntry.scope_type == "cell",
                MetricEntry.scope_id == cell_id,
                MetricEntry.entry_date >= month_start,
                MetricEntry.entry_date <= month_end,
            )
        ).order_by(MetricEntry.entry_date)
    )
    entries = entry_result.scalars().all()
    entries_by_metric: dict[UUID, list[MetricEntry]] = {}
    for e in entries:
        entries_by_metric.setdefault(e.metric_id, []).append(e)

    # Build response per category
    board_cats = []
    for cat in categories:
        cat_metrics = metrics_by_cat.get(cat.id, [])
        if not cat_metrics:
            continue

        # Build BoardMetricInfo for each metric in the category
        metric_infos = []
        primary_info = None
        for metric in cat_metrics:
            target = targets_by_metric.get(metric.id)
            m_entries = entries_by_metric.get(metric.id, [])

            target_resp = KPITargetResponse(
                value=target.target_value if target else 0,
                direction=metric.direction,
            )
            entry_resps = [
                KPIEntryResponse(
                    date=e.entry_date, actual=e.actual_value,
                    status=e.status, notes=e.notes, weight_value=e.weight_value,
                )
                for e in m_entries
            ]
            g = sum(1 for e in m_entries if e.status == "green")
            r = sum(1 for e in m_entries if e.status != "green")
            total = len(m_entries)

            info = BoardMetricInfo(
                metric_id=metric.id,
                metric_name=metric.name,
                short_code=metric.short_code,
                is_primary=metric.is_primary,
                direction=metric.direction,
                unit=metric.unit,
                weight_label=metric.weight_label,
                weight_unit=metric.weight_unit,
                target=target_resp,
                entries=entry_resps,
                summary=KPICategorySummary(
                    total_days=total, green=g, red=r,
                    pct_on_target=round(g / total * 100) if total else 0,
                ),
            )
            metric_infos.append(info)
            if metric.is_primary:
                primary_info = info

        # Fall back to first metric if no primary set
        if not primary_info:
            primary_info = metric_infos[0]

        board_cats.append(KPIBoardCategory(
            id=cat.id,
            key=cat.short_code,
            label=cat.name,
            color=cat.color,
            direction=primary_info.direction,
            metrics=metric_infos,
            metric_id=primary_info.metric_id,
            weight_label=primary_info.weight_label,
            weight_unit=primary_info.weight_unit,
            target=primary_info.target,
            entries=primary_info.entries,
            summary=primary_info.summary,
        ))

    return KPIBoardResponse(
        cell=CellInfo(id=cell.id, name=cell.name, department=dept.name, facility=fac.name),
        categories=board_cats,
    )


async def get_board_actions(
    db: AsyncSession, cell_id: UUID, year: int, month: int
) -> KPIActionsResponse:
    """Get all non-green entries for the month as action items."""
    month_start = date(year, month, 1)
    month_end = date(year, month, calendar.monthrange(year, month)[1])

    result = await db.execute(
        select(MetricEntry, MetricDefinition, KPICategory, MetricTarget)
        .join(MetricDefinition, MetricEntry.metric_id == MetricDefinition.id)
        .join(KPICategory, MetricDefinition.category_id == KPICategory.id)
        .outerjoin(MetricTarget, and_(
            MetricTarget.metric_id == MetricEntry.metric_id,
            MetricTarget.scope_type == "cell",
            MetricTarget.scope_id == MetricEntry.scope_id,
        ))
        .where(
            and_(
                MetricEntry.scope_type == "cell",
                MetricEntry.scope_id == cell_id,
                MetricEntry.entry_date >= month_start,
                MetricEntry.entry_date <= month_end,
                MetricEntry.status != "green",
            )
        )
        .order_by(MetricEntry.entry_date)
    )

    items = []
    for entry, metric, cat, target in result.all():
        items.append(KPIActionItem(
            category_key=cat.short_code,
            category_label=cat.name,
            category_color=cat.color,
            date=entry.entry_date,
            day=entry.entry_date.day,
            actual=entry.actual_value,
            target=target.target_value if target else 0,
            status=entry.status,
        ))

    items.sort(key=lambda x: (0 if x.status == "red" else 1, x.date))
    return KPIActionsResponse(items=items)


# --- Scope-level entity lookups ---

_SCOPE_MODEL_MAP = {
    "organization": Organization,
    "region": Region,
    "facility": Facility,
    "department": Department,
}

_CHILD_TYPE_MAP = {
    "organization": ("region", Region, Region.organization_id),
    "region": ("facility", Facility, Facility.region_id),
    "facility": ("department", Department, Department.facility_id),
    "department": ("cell", Cell, Cell.department_id),
}


async def _get_scope_entity(db: AsyncSession, scope_type: str, scope_id: UUID):
    """Get the entity name and child info for a scope."""
    model = _SCOPE_MODEL_MAP.get(scope_type)
    if not model:
        raise ValueError(f"Invalid scope_type: {scope_type}")
    result = await db.execute(select(model).where(model.id == scope_id))
    entity = result.scalar_one_or_none()
    if not entity:
        raise ValueError(f"{scope_type.title()} not found")
    return entity


async def _get_children(db: AsyncSession, scope_type: str, scope_id: UUID) -> list[ScopeChildInfo]:
    """Get direct children of a scope entity, accounting for rollup overrides."""
    child_info = _CHILD_TYPE_MAP.get(scope_type)
    if not child_info:
        return []
    child_type, child_model, fk_col = child_info
    result = await db.execute(
        select(child_model).where(fk_col == scope_id).order_by(child_model.name)
    )
    children = [
        ScopeChildInfo(id=c.id, name=c.name, scope_type=child_type)
        for c in result.scalars().all()
    ]

    # Remove children that have overrides pointing away
    away_result = await db.execute(
        select(MetricRollupOverride.source_scope_id).where(
            MetricRollupOverride.source_scope_type == child_type,
            MetricRollupOverride.target_scope_id != scope_id,
        )
    )
    away_ids = {r[0] for r in away_result.all()}
    children = [c for c in children if c.id not in away_ids]

    # Add virtual children from overrides pointing to this scope
    added_result = await db.execute(
        select(MetricRollupOverride).where(
            MetricRollupOverride.target_scope_type == scope_type,
            MetricRollupOverride.target_scope_id == scope_id,
        )
    )
    _SCOPE_MODEL_FOR_CHILD = {
        "cell": Cell, "department": Department, "facility": Facility, "region": Region,
    }
    for ov in added_result.scalars().all():
        model = _SCOPE_MODEL_FOR_CHILD.get(ov.source_scope_type)
        if model:
            entity_result = await db.execute(select(model).where(model.id == ov.source_scope_id))
            entity = entity_result.scalar_one_or_none()
            if entity:
                if not any(c.id == entity.id for c in children):
                    children.append(ScopeChildInfo(id=entity.id, name=entity.name, scope_type=ov.source_scope_type))

    children.sort(key=lambda c: c.name)
    return children


async def _get_reference_targets(
    db: AsyncSession, scope_type: str, scope_id: UUID,
    cell_ids: list[UUID], metrics: list[MetricDefinition]
) -> dict[UUID, MetricTarget]:
    """Get targets for each metric. Checks scope-level first, falls back to cell targets."""
    metric_ids = [m.id for m in metrics]

    # 1. Check for scope-level targets first (exact match)
    scope_target_result = await db.execute(
        select(MetricTarget).where(
            and_(
                MetricTarget.metric_id.in_(metric_ids),
                MetricTarget.scope_type == scope_type,
                MetricTarget.scope_id == scope_id,
            )
        )
    )
    scope_targets = {t.metric_id: t for t in scope_target_result.scalars().all()}

    # 2. For metrics without scope-level targets, fall back to cell targets
    missing_ids = [mid for mid in metric_ids if mid not in scope_targets]
    cell_targets: dict[UUID, MetricTarget] = {}
    if missing_ids and cell_ids:
        cell_target_result = await db.execute(
            select(MetricTarget).where(
                and_(
                    MetricTarget.metric_id.in_(missing_ids),
                    MetricTarget.scope_type == "cell",
                    MetricTarget.scope_id.in_(cell_ids),
                )
            )
        )
        for t in cell_target_result.scalars().all():
            if t.metric_id not in cell_targets:
                cell_targets[t.metric_id] = t

    # Merge: scope-level takes priority
    return {**cell_targets, **scope_targets}


async def get_scope_board_data(
    db: AsyncSession, scope_type: str, scope_id: UUID, year: int, month: int
) -> ScopeBoardResponse:
    """Get rolled-up SQDP board data for any non-cell scope."""
    entity = await _get_scope_entity(db, scope_type, scope_id)
    children = await _get_children(db, scope_type, scope_id)

    # Get all cells under this scope with production volumes
    cells_with_vol = await get_child_cells_with_volume(db, scope_type, scope_id)
    if not cells_with_vol:
        return ScopeBoardResponse(
            scope=ScopeInfo(id=entity.id, name=entity.name, scope_type=scope_type, child_count=len(children)),
            categories=[],
            children=children,
        )

    cell_ids = [c[0] for c in cells_with_vol]
    vol_map = dict(cells_with_vol)

    # Get active categories
    cat_result = await db.execute(
        select(KPICategory).where(KPICategory.is_active == True).order_by(KPICategory.sort_order)
    )
    categories = cat_result.scalars().all()

    # Get active base metrics
    metric_result = await db.execute(
        select(MetricDefinition).where(
            and_(
                MetricDefinition.is_active == True,
                MetricDefinition.applies_to_cell == True,
                MetricDefinition.formula.is_(None),
            )
        ).order_by(MetricDefinition.sort_order)
    )
    metrics = metric_result.scalars().all()

    # Group metrics by category
    metrics_by_cat: dict[UUID, list[MetricDefinition]] = {}
    for m in metrics:
        metrics_by_cat.setdefault(m.category_id, []).append(m)

    # Get reference targets
    targets = await _get_reference_targets(db, scope_type, scope_id, cell_ids, metrics)

    # Get all metric entries for these cells for the month
    metric_ids = [m.id for m in metrics]
    month_start = date(year, month, 1)
    month_end = date(year, month, calendar.monthrange(year, month)[1])
    entry_result = await db.execute(
        select(MetricEntry).where(
            and_(
                MetricEntry.metric_id.in_(metric_ids),
                MetricEntry.scope_type == "cell",
                MetricEntry.scope_id.in_(cell_ids),
                MetricEntry.entry_date >= month_start,
                MetricEntry.entry_date <= month_end,
            )
        ).order_by(MetricEntry.entry_date)
    )
    all_entries = entry_result.scalars().all()

    # Group entries by (metric_id, date) for rollup
    entries_by_metric_date: dict[tuple[UUID, date], list[MetricEntry]] = {}
    for e in all_entries:
        key = (e.metric_id, e.entry_date)
        entries_by_metric_date.setdefault(key, []).append(e)

    # Build board categories
    board_cats = []
    for cat in categories:
        cat_metrics = metrics_by_cat.get(cat.id, [])
        if not cat_metrics:
            continue

        metric_infos = []
        primary_info = None

        for metric in cat_metrics:
            target = targets.get(metric.id)
            target_resp = KPITargetResponse(
                value=target.target_value if target else 0,
                direction=metric.direction,
            )

            # Compute rolled-up entries for each day
            entry_resps = []
            for day_num in range(1, calendar.monthrange(year, month)[1] + 1):
                d = date(year, month, day_num)
                day_entries = entries_by_metric_date.get((metric.id, d), [])
                if not day_entries:
                    continue

                total_weight = 0.0
                weighted_sum = 0.0
                for me in day_entries:
                    w = me.weight_value if me.weight_value is not None else vol_map.get(me.scope_id, 1.0)
                    weighted_sum += me.actual_value * w
                    total_weight += w
                avg_val = round(weighted_sum / total_weight, 2) if total_weight > 0 else 0

                status = compute_status(avg_val, target, metric) if target else "green"
                entry_resps.append(KPIEntryResponse(date=d, actual=avg_val, status=status, notes=None))

            g = sum(1 for e in entry_resps if e.status == "green")
            r = sum(1 for e in entry_resps if e.status != "green")
            total = len(entry_resps)

            info = BoardMetricInfo(
                metric_id=metric.id,
                metric_name=metric.name,
                short_code=metric.short_code,
                is_primary=metric.is_primary,
                direction=metric.direction,
                unit=metric.unit,
                weight_label=metric.weight_label,
                weight_unit=metric.weight_unit,
                target=target_resp,
                entries=entry_resps,
                summary=KPICategorySummary(
                    total_days=total, green=g, red=r,
                    pct_on_target=round(g / total * 100) if total else 0,
                ),
            )
            metric_infos.append(info)
            if metric.is_primary:
                primary_info = info

        if not primary_info:
            primary_info = metric_infos[0]

        board_cats.append(KPIBoardCategory(
            id=cat.id,
            key=cat.short_code,
            label=cat.name,
            color=cat.color,
            direction=primary_info.direction,
            metrics=metric_infos,
            metric_id=primary_info.metric_id,
            weight_label=primary_info.weight_label,
            weight_unit=primary_info.weight_unit,
            target=primary_info.target,
            entries=primary_info.entries,
            summary=primary_info.summary,
        ))

    return ScopeBoardResponse(
        scope=ScopeInfo(id=entity.id, name=entity.name, scope_type=scope_type, child_count=len(children)),
        categories=board_cats,
        children=children,
    )


async def get_scope_board_actions(
    db: AsyncSession, scope_type: str, scope_id: UUID, year: int, month: int
) -> KPIActionsResponse:
    """Get rolled-up non-green action items for a scope."""
    board = await get_scope_board_data(db, scope_type, scope_id, year, month)

    items = []
    for cat in board.categories:
        for entry in cat.entries:
            if entry.status != "green":
                items.append(KPIActionItem(
                    category_key=cat.key,
                    category_label=cat.label,
                    category_color=cat.color,
                    date=entry.date,
                    day=entry.date.day,
                    actual=entry.actual,
                    target=cat.target.value,
                    status=entry.status,
                ))

    items.sort(key=lambda x: (0 if x.status == "red" else 1, x.date))
    return KPIActionsResponse(items=items)


async def get_data_entry_form(
    db: AsyncSession, cell_id: UUID, entry_date: date
) -> DataEntryFormResponse:
    """Get all cell-applicable base metrics with current values for a given date."""
    # Get cell info
    cell_result = await db.execute(
        select(Cell, Department, Facility)
        .join(Department, Cell.department_id == Department.id)
        .join(Facility, Department.facility_id == Facility.id)
        .where(Cell.id == cell_id)
    )
    row = cell_result.one_or_none()
    if not row:
        raise ValueError("Cell not found")
    cell, dept, fac = row

    # Get active base metrics that apply to cells
    metric_result = await db.execute(
        select(MetricDefinition, KPICategory)
        .join(KPICategory, MetricDefinition.category_id == KPICategory.id)
        .where(
            and_(
                MetricDefinition.is_active == True,
                MetricDefinition.applies_to_cell == True,
                MetricDefinition.formula.is_(None),
            )
        )
        .order_by(KPICategory.sort_order, MetricDefinition.sort_order)
    )
    metric_rows = metric_result.all()

    # Get current entries for this date
    metric_ids = [m.id for m, _ in metric_rows]
    entry_result = await db.execute(
        select(MetricEntry).where(
            and_(
                MetricEntry.metric_id.in_(metric_ids),
                MetricEntry.scope_type == "cell",
                MetricEntry.scope_id == cell_id,
                MetricEntry.entry_date == entry_date,
            )
        )
    )
    entries_by_metric = {e.metric_id: e for e in entry_result.scalars().all()}

    # Get targets
    target_result = await db.execute(
        select(MetricTarget).where(
            and_(
                MetricTarget.metric_id.in_(metric_ids),
                MetricTarget.scope_type == "cell",
                MetricTarget.scope_id == cell_id,
            )
        )
    )
    targets_by_metric = {t.metric_id: t for t in target_result.scalars().all()}

    # Build response
    data_metrics = []
    for metric, cat in metric_rows:
        entry = entries_by_metric.get(metric.id)
        target = targets_by_metric.get(metric.id)
        data_metrics.append(DataEntryMetric(
            metric_id=metric.id,
            metric_name=metric.name,
            short_code=metric.short_code,
            category_key=cat.short_code,
            category_color=cat.color,
            unit=metric.unit,
            direction=metric.direction,
            weight_label=metric.weight_label,
            weight_unit=metric.weight_unit,
            current_value=entry.actual_value if entry else None,
            current_weight=entry.weight_value if entry else None,
            current_notes=entry.notes if entry else None,
            target_value=target.target_value if target else None,
            threshold_yellow=target.threshold_yellow if target else None,
            threshold_red=target.threshold_red if target else None,
        ))

    return DataEntryFormResponse(
        cell=CellInfo(id=cell.id, name=cell.name, department=dept.name, facility=fac.name),
        date=entry_date,
        metrics=data_metrics,
    )


async def get_scope_breakdown(
    db: AsyncSession, scope_type: str, scope_id: UUID,
    entry_date: date, metric_id: UUID
) -> BreakdownResponse:
    """Get per-child breakdown of a metric value on a given date for a scope."""
    # Get metric
    metric_result = await db.execute(
        select(MetricDefinition).where(MetricDefinition.id == metric_id)
    )
    metric = metric_result.scalar_one_or_none()
    if not metric:
        raise ValueError("Metric not found")

    # Get child cells with volumes
    cells_with_vol = await get_child_cells_with_volume(db, scope_type, scope_id)
    if not cells_with_vol:
        return BreakdownResponse(
            date=entry_date, metric_name=metric.name,
            metric_short_code=metric.short_code, rolled_up_value=0, children=[],
        )

    cell_ids = [c[0] for c in cells_with_vol]
    vol_map = dict(cells_with_vol)

    # Get cell names
    cell_result = await db.execute(
        select(Cell).where(Cell.id.in_(cell_ids))
    )
    cell_name_map = {c.id: c.name for c in cell_result.scalars().all()}

    # Get entries for this date
    entry_result = await db.execute(
        select(MetricEntry).where(
            and_(
                MetricEntry.metric_id == metric_id,
                MetricEntry.scope_type == "cell",
                MetricEntry.scope_id.in_(cell_ids),
                MetricEntry.entry_date == entry_date,
            )
        )
    )
    entries_by_cell = {e.scope_id: e for e in entry_result.scalars().all()}

    # Build children and compute rolled-up value
    children = []
    total_weight = 0.0
    weighted_sum = 0.0
    for cell_id, vol in cells_with_vol:
        entry = entries_by_cell.get(cell_id)
        if entry:
            w = entry.weight_value if entry.weight_value is not None else vol
            weighted_sum += entry.actual_value * w
            total_weight += w
        children.append(BreakdownChild(
            scope_id=cell_id,
            scope_type="cell",
            name=cell_name_map.get(cell_id, str(cell_id)[:8]),
            actual_value=entry.actual_value if entry else None,
            weight_value=entry.weight_value if entry else None,
            status=entry.status if entry else None,
        ))

    rolled_up = round(weighted_sum / total_weight, 2) if total_weight > 0 else 0

    return BreakdownResponse(
        date=entry_date,
        metric_name=metric.name,
        metric_short_code=metric.short_code,
        rolled_up_value=rolled_up,
        children=children,
    )
