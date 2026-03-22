import ast
import re
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.models.user import User
from app.models.kpi import MetricDefinition, MetricTarget, MetricRollupOverride, MetricRollupCache, KPICategory
from app.models.org import Organization, Region, Facility, Department, Cell
from app.schemas.kpi import (
    MetricDefinitionCreate, MetricDefinitionUpdate, MetricDefinitionResponse,
    MetricTargetCreate, MetricTargetResponse, FormulaValidation,
    RollupOverrideCreate, RollupOverrideResponse, LinkageMapNode,
)
from app.dependencies import require_admin, require_settings_access
from app.services.changelog_service import log_change

router = APIRouter(prefix="/metrics", tags=["metrics"])

# Safe formula tokens
ALLOWED_OPS = {ast.Add, ast.Sub, ast.Mult, ast.Div, ast.USub, ast.UAdd}
IDENTIFIER_RE = re.compile(r'[a-z][a-z0-9_]*')


def validate_formula(formula: str) -> FormulaValidation:
    """Validate a formula string is safe arithmetic over metric short_codes."""
    if not formula or not formula.strip():
        return FormulaValidation(formula=formula, is_valid=False, error="Formula is empty")

    try:
        tree = ast.parse(formula, mode='eval')
    except SyntaxError as e:
        return FormulaValidation(formula=formula, is_valid=False, error=f"Syntax error: {e}")

    referenced = []

    def check_node(node):
        if isinstance(node, ast.Expression):
            check_node(node.body)
        elif isinstance(node, ast.BinOp):
            if type(node.op) not in ALLOWED_OPS:
                raise ValueError(f"Unsupported operator: {type(node.op).__name__}")
            check_node(node.left)
            check_node(node.right)
        elif isinstance(node, ast.UnaryOp):
            if type(node.op) not in ALLOWED_OPS:
                raise ValueError(f"Unsupported operator: {type(node.op).__name__}")
            check_node(node.operand)
        elif isinstance(node, ast.Constant):
            if not isinstance(node.value, (int, float)):
                raise ValueError(f"Only numeric constants allowed, got {type(node.value)}")
        elif isinstance(node, ast.Name):
            if not IDENTIFIER_RE.fullmatch(node.id):
                raise ValueError(f"Invalid identifier: {node.id}")
            referenced.append(node.id)
        else:
            raise ValueError(f"Unsupported expression type: {type(node).__name__}")

    try:
        check_node(tree)
    except ValueError as e:
        return FormulaValidation(formula=formula, is_valid=False, error=str(e))

    return FormulaValidation(formula=formula, is_valid=True, referenced_metrics=referenced)


async def _enrich_metric(db: AsyncSession, m: MetricDefinition) -> MetricDefinitionResponse:
    """Add category_name to response."""
    resp = MetricDefinitionResponse.model_validate(m)
    result = await db.execute(select(KPICategory.name).where(KPICategory.id == m.category_id))
    resp.category_name = result.scalar_one_or_none()
    return resp


@router.get("/definitions", response_model=list[MetricDefinitionResponse])
async def list_definitions(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_settings_access),
):
    result = await db.execute(
        select(MetricDefinition).order_by(MetricDefinition.sort_order, MetricDefinition.name)
    )
    metrics = result.scalars().all()
    return [await _enrich_metric(db, m) for m in metrics]


@router.post("/definitions", response_model=MetricDefinitionResponse, status_code=201)
async def create_definition(
    body: MetricDefinitionCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    # Check unique short_code
    existing = await db.execute(
        select(MetricDefinition).where(MetricDefinition.short_code == body.short_code)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail=f"Metric with short_code '{body.short_code}' already exists")

    # Validate formula if provided
    if body.formula:
        validation = validate_formula(body.formula)
        if not validation.is_valid:
            raise HTTPException(status_code=400, detail=f"Invalid formula: {validation.error}")

    metric = MetricDefinition(**body.model_dump())

    # Enforce single primary per category
    if metric.is_primary:
        await db.execute(
            select(MetricDefinition).where(
                MetricDefinition.category_id == metric.category_id,
                MetricDefinition.is_primary == True,
            )
        )
        # Unset other primaries in this category
        from sqlalchemy import update
        await db.execute(
            update(MetricDefinition)
            .where(MetricDefinition.category_id == metric.category_id, MetricDefinition.is_primary == True)
            .values(is_primary=False)
        )

    db.add(metric)
    await db.flush()
    await log_change(db, current_user.id, "created", "metric", metric.id, metric.name)
    return await _enrich_metric(db, metric)


@router.patch("/definitions/{metric_id}", response_model=MetricDefinitionResponse)
async def update_definition(
    metric_id: UUID,
    body: MetricDefinitionUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_settings_access),
):
    result = await db.execute(select(MetricDefinition).where(MetricDefinition.id == metric_id))
    metric = result.scalar_one_or_none()
    if not metric:
        raise HTTPException(status_code=404, detail="Metric definition not found")

    updates = body.model_dump(exclude_unset=True)
    if "formula" in updates and updates["formula"]:
        validation = validate_formula(updates["formula"])
        if not validation.is_valid:
            raise HTTPException(status_code=400, detail=f"Invalid formula: {validation.error}")

    # Enforce single primary per category
    if updates.get("is_primary"):
        from sqlalchemy import update as sa_update
        cat_id = updates.get("category_id", metric.category_id)
        await db.execute(
            sa_update(MetricDefinition)
            .where(MetricDefinition.category_id == cat_id, MetricDefinition.is_primary == True,
                   MetricDefinition.id != metric.id)
            .values(is_primary=False)
        )

    for field, value in updates.items():
        setattr(metric, field, value)
    await db.flush()
    await log_change(db, current_user.id, "updated", "metric", metric.id, metric.name)
    return await _enrich_metric(db, metric)


@router.post("/validate-formula", response_model=FormulaValidation)
async def validate_formula_endpoint(
    body: FormulaValidation,
    _: User = Depends(require_settings_access),
):
    return validate_formula(body.formula)


@router.get("/targets", response_model=list[MetricTargetResponse])
async def list_targets(
    metric_id: UUID | None = None,
    scope_type: str | None = None,
    scope_id: UUID | None = None,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_settings_access),
):
    q = select(MetricTarget)
    if metric_id:
        q = q.where(MetricTarget.metric_id == metric_id)
    if scope_type:
        q = q.where(MetricTarget.scope_type == scope_type)
    if scope_id:
        q = q.where(MetricTarget.scope_id == scope_id)
    result = await db.execute(q)
    return [MetricTargetResponse.model_validate(t) for t in result.scalars().all()]


@router.post("/targets", response_model=MetricTargetResponse, status_code=201)
async def create_target(
    body: MetricTargetCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_settings_access),
):
    target = MetricTarget(**body.model_dump())
    db.add(target)
    await db.flush()
    return MetricTargetResponse.model_validate(target)


@router.patch("/targets/{target_id}", response_model=MetricTargetResponse)
async def update_target(
    target_id: UUID,
    body: MetricTargetCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_settings_access),
):
    result = await db.execute(select(MetricTarget).where(MetricTarget.id == target_id))
    target = result.scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Target not found")
    for field, value in body.model_dump().items():
        setattr(target, field, value)
    await db.flush()
    return MetricTargetResponse.model_validate(target)


@router.delete("/targets/{target_id}", status_code=204)
async def delete_target(
    target_id: UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_settings_access),
):
    result = await db.execute(select(MetricTarget).where(MetricTarget.id == target_id))
    target = result.scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Target not found")
    await db.delete(target)


# --- Scope name resolution helper ---
_SCOPE_MODELS = {
    "organization": Organization,
    "region": Region,
    "facility": Facility,
    "department": Department,
    "cell": Cell,
}


async def _resolve_scope_name(db: AsyncSession, scope_type: str, scope_id: UUID) -> str:
    model = _SCOPE_MODELS.get(scope_type)
    if not model:
        return "Unknown"
    result = await db.execute(select(model.name).where(model.id == scope_id))
    return result.scalar_one_or_none() or "Unknown"


async def _enrich_override(db: AsyncSession, ov: MetricRollupOverride) -> RollupOverrideResponse:
    source_name = await _resolve_scope_name(db, ov.source_scope_type, ov.source_scope_id)
    target_name = await _resolve_scope_name(db, ov.target_scope_type, ov.target_scope_id)
    return RollupOverrideResponse(
        id=ov.id,
        source_scope_type=ov.source_scope_type,
        source_scope_id=ov.source_scope_id,
        source_name=source_name,
        target_scope_type=ov.target_scope_type,
        target_scope_id=ov.target_scope_id,
        target_name=target_name,
        created_by=ov.created_by,
        created_at=ov.created_at,
    )


# --- Rollup Override endpoints ---

@router.get("/rollup-overrides", response_model=list[RollupOverrideResponse])
async def list_rollup_overrides(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_settings_access),
):
    result = await db.execute(select(MetricRollupOverride).order_by(MetricRollupOverride.created_at))
    overrides = result.scalars().all()
    return [await _enrich_override(db, ov) for ov in overrides]


@router.post("/rollup-overrides", response_model=RollupOverrideResponse, status_code=201)
async def create_rollup_override(
    body: RollupOverrideCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_settings_access),
):
    # Validate scope types
    valid_source = {"department", "facility", "cell"}
    valid_target = {"department", "facility", "region", "organization"}
    if body.source_scope_type not in valid_source:
        raise HTTPException(status_code=400, detail=f"Source scope must be one of: {valid_source}")
    if body.target_scope_type not in valid_target:
        raise HTTPException(status_code=400, detail=f"Target scope must be one of: {valid_target}")

    # Validate that target is at least one level higher than source
    level_order = {"cell": 0, "department": 1, "facility": 2, "region": 3, "organization": 4}
    if level_order.get(body.target_scope_type, 0) <= level_order.get(body.source_scope_type, 0):
        raise HTTPException(status_code=400, detail="Target scope must be a higher level than source scope")

    # Verify source and target entities exist
    source_name = await _resolve_scope_name(db, body.source_scope_type, body.source_scope_id)
    if source_name == "Unknown":
        raise HTTPException(status_code=404, detail="Source entity not found")
    target_name = await _resolve_scope_name(db, body.target_scope_type, body.target_scope_id)
    if target_name == "Unknown":
        raise HTTPException(status_code=404, detail="Target entity not found")

    # Check for existing override on this source
    existing = await db.execute(
        select(MetricRollupOverride).where(
            MetricRollupOverride.source_scope_type == body.source_scope_type,
            MetricRollupOverride.source_scope_id == body.source_scope_id,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="An override already exists for this source. Delete it first.")

    override = MetricRollupOverride(
        source_scope_type=body.source_scope_type,
        source_scope_id=body.source_scope_id,
        target_scope_type=body.target_scope_type,
        target_scope_id=body.target_scope_id,
        created_by=current_user.id,
    )
    db.add(override)
    await db.flush()

    # Invalidate all rollup cache (overrides can affect many scopes)
    await db.execute(delete(MetricRollupCache))

    await log_change(db, current_user.id, "created", "rollup_override",
                     override.id, f"{source_name} → {target_name}")
    return await _enrich_override(db, override)


@router.delete("/rollup-overrides/{override_id}", status_code=204)
async def delete_rollup_override(
    override_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_settings_access),
):
    result = await db.execute(select(MetricRollupOverride).where(MetricRollupOverride.id == override_id))
    override = result.scalar_one_or_none()
    if not override:
        raise HTTPException(status_code=404, detail="Override not found")

    source_name = await _resolve_scope_name(db, override.source_scope_type, override.source_scope_id)
    target_name = await _resolve_scope_name(db, override.target_scope_type, override.target_scope_id)

    await db.delete(override)
    await db.execute(delete(MetricRollupCache))

    await log_change(db, current_user.id, "deleted", "rollup_override",
                     override_id, f"{source_name} → {target_name}")


# --- Linkage Map endpoint ---

@router.get("/linkage-map", response_model=list[LinkageMapNode])
async def get_linkage_map(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_settings_access),
):
    """Build full org tree annotated with rollup overrides."""
    # Load all overrides
    ov_result = await db.execute(select(MetricRollupOverride))
    overrides = ov_result.scalars().all()

    # Index overrides by source and target
    override_by_source: dict = {}
    overrides_by_target: dict = {}
    for ov in overrides:
        override_by_source[(ov.source_scope_type, str(ov.source_scope_id))] = ov
        overrides_by_target.setdefault((ov.target_scope_type, str(ov.target_scope_id)), []).append(ov)

    # Load full hierarchy
    orgs = (await db.execute(select(Organization).order_by(Organization.name))).scalars().all()
    regions = (await db.execute(select(Region).order_by(Region.name))).scalars().all()
    facilities = (await db.execute(select(Facility).order_by(Facility.name))).scalars().all()
    departments = (await db.execute(select(Department).order_by(Department.name))).scalars().all()
    cells = (await db.execute(select(Cell).order_by(Cell.name))).scalars().all()

    # Index by parent
    regions_by_org: dict = {}
    for r in regions:
        regions_by_org.setdefault(str(r.organization_id), []).append(r)
    facilities_by_region: dict = {}
    for f in facilities:
        facilities_by_region.setdefault(str(f.region_id), []).append(f)
    depts_by_facility: dict = {}
    for d in departments:
        depts_by_facility.setdefault(str(d.facility_id), []).append(d)
    cells_by_dept: dict = {}
    for c in cells:
        cells_by_dept.setdefault(str(c.department_id), []).append(c)

    async def enrich_ov(ov):
        return await _enrich_override(db, ov)

    def get_source_ov(scope_type, scope_id):
        return override_by_source.get((scope_type, str(scope_id)))

    def get_target_ovs(scope_type, scope_id):
        return overrides_by_target.get((scope_type, str(scope_id)), [])

    # Build tree
    tree = []
    for org in orgs:
        org_children = []
        for reg in regions_by_org.get(str(org.id), []):
            reg_children = []
            for fac in facilities_by_region.get(str(reg.id), []):
                fac_children = []
                for dept in depts_by_facility.get(str(fac.id), []):
                    dept_cells = []
                    for c in cells_by_dept.get(str(dept.id), []):
                        cell_ov = get_source_ov("cell", c.id)
                        dept_cells.append(LinkageMapNode(
                            id=c.id, name=c.name, scope_type="cell",
                            override_to=await enrich_ov(cell_ov) if cell_ov else None,
                        ))
                    dept_ov = get_source_ov("department", dept.id)
                    fac_children.append(LinkageMapNode(
                        id=dept.id, name=dept.name, scope_type="department",
                        children=dept_cells,
                        override_to=await enrich_ov(dept_ov) if dept_ov else None,
                        overridden_from=[await enrich_ov(ov) for ov in get_target_ovs("department", dept.id)],
                    ))
                fac_ov = get_source_ov("facility", fac.id)
                reg_children.append(LinkageMapNode(
                    id=fac.id, name=fac.name, scope_type="facility",
                    children=fac_children,
                    override_to=await enrich_ov(fac_ov) if fac_ov else None,
                    overridden_from=[await enrich_ov(ov) for ov in get_target_ovs("facility", fac.id)],
                ))
            reg_ov = get_source_ov("region", reg.id)
            org_children.append(LinkageMapNode(
                id=reg.id, name=reg.name, scope_type="region",
                children=reg_children,
                override_to=await enrich_ov(reg_ov) if reg_ov else None,
                overridden_from=[await enrich_ov(ov) for ov in get_target_ovs("region", reg.id)],
            ))
        tree.append(LinkageMapNode(
            id=org.id, name=org.name, scope_type="organization",
            children=org_children,
            overridden_from=[await enrich_ov(ov) for ov in get_target_ovs("organization", org.id)],
        ))
    return tree
