from uuid import UUID
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.models.user import User
from app.models.kpi import KPICategory, MetricDefinition, MetricEntry, MetricTarget
from app.schemas.kpi import (
    KPICategoryResponse, KPIBoardResponse, KPIActionsResponse, KPIEntryCreate, KPIEntryResponse,
    ScopeBoardResponse, DataEntryFormResponse, BreakdownResponse,
)
from app.dependencies import get_current_user
from app.services.kpi_service import (
    get_board_data, get_board_actions, compute_status,
    get_scope_board_data, get_scope_board_actions, get_data_entry_form,
    get_scope_breakdown,
)
from app.services.rollup_service import invalidate_rollup_cache
from app.services.changelog_service import log_change
from app.services.scope_service import validate_cell_access

router = APIRouter(prefix="/kpi", tags=["kpi"])


@router.get("/categories", response_model=list[KPICategoryResponse])
async def list_categories(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    result = await db.execute(
        select(KPICategory).where(KPICategory.is_active == True).order_by(KPICategory.sort_order)
    )
    return [KPICategoryResponse.model_validate(c) for c in result.scalars().all()]


@router.get("/board/{cell_id}", response_model=KPIBoardResponse)
async def get_board(
    cell_id: UUID,
    month: str = Query(default=None, description="YYYY-MM format"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if month:
        year, mo = int(month.split("-")[0]), int(month.split("-")[1])
    else:
        today = date.today()
        year, mo = today.year, today.month

    try:
        return await get_board_data(db, cell_id, year, mo)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/board/{cell_id}/actions", response_model=KPIActionsResponse)
async def get_actions(
    cell_id: UUID,
    month: str = Query(default=None, description="YYYY-MM format"),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    if month:
        year, mo = int(month.split("-")[0]), int(month.split("-")[1])
    else:
        today = date.today()
        year, mo = today.year, today.month

    return await get_board_actions(db, cell_id, year, mo)


@router.get("/board/scope/{scope_type}/{scope_id}", response_model=ScopeBoardResponse)
async def get_scope_board(
    scope_type: str,
    scope_id: UUID,
    month: str = Query(default=None, description="YYYY-MM format"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if scope_type not in ("organization", "region", "facility", "department"):
        raise HTTPException(status_code=400, detail="Invalid scope_type")
    if month:
        year, mo = int(month.split("-")[0]), int(month.split("-")[1])
    else:
        today = date.today()
        year, mo = today.year, today.month
    try:
        return await get_scope_board_data(db, scope_type, scope_id, year, mo)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/board/scope/{scope_type}/{scope_id}/actions", response_model=KPIActionsResponse)
async def get_scope_actions(
    scope_type: str,
    scope_id: UUID,
    month: str = Query(default=None, description="YYYY-MM format"),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    if scope_type not in ("organization", "region", "facility", "department"):
        raise HTTPException(status_code=400, detail="Invalid scope_type")
    if month:
        year, mo = int(month.split("-")[0]), int(month.split("-")[1])
    else:
        today = date.today()
        year, mo = today.year, today.month
    return await get_scope_board_actions(db, scope_type, scope_id, year, mo)


@router.get("/board/scope/{scope_type}/{scope_id}/breakdown", response_model=BreakdownResponse)
async def get_breakdown(
    scope_type: str,
    scope_id: UUID,
    entry_date: str = Query(description="YYYY-MM-DD format"),
    metric_id: UUID = Query(description="Metric ID"),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Get per-child breakdown of a metric for a specific date on a scope board."""
    if scope_type not in ("organization", "region", "facility", "department"):
        raise HTTPException(status_code=400, detail="Invalid scope_type")
    try:
        d = date.fromisoformat(entry_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format, use YYYY-MM-DD")
    try:
        return await get_scope_breakdown(db, scope_type, scope_id, d, metric_id)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


async def _resolve_metric(db: AsyncSession, body: KPIEntryCreate) -> MetricDefinition:
    """Resolve metric from metric_id or category_id (backward compat)."""
    if body.metric_id:
        result = await db.execute(
            select(MetricDefinition).where(MetricDefinition.id == body.metric_id)
        )
        metric = result.scalar_one_or_none()
        if not metric:
            raise HTTPException(status_code=404, detail="Metric not found")
        return metric

    if body.category_id:
        # Legacy: look up base metric for this category
        result = await db.execute(
            select(MetricDefinition).where(
                and_(
                    MetricDefinition.category_id == body.category_id,
                    MetricDefinition.formula.is_(None),
                    MetricDefinition.is_active == True,
                )
            )
        )
        metric = result.scalar_one_or_none()
        if not metric:
            raise HTTPException(status_code=404, detail="No metric found for this category")
        return metric

    raise HTTPException(status_code=400, detail="Either metric_id or category_id is required")


async def _upsert_metric_entry(
    db: AsyncSession, body: KPIEntryCreate, metric: MetricDefinition,
    target: MetricTarget, current_user: User
) -> tuple[MetricEntry, bool]:
    """Create or update a MetricEntry. Returns (entry, is_new)."""
    status = compute_status(body.actual_value, target, metric)

    existing = await db.execute(
        select(MetricEntry).where(
            and_(
                MetricEntry.metric_id == metric.id,
                MetricEntry.scope_type == "cell",
                MetricEntry.scope_id == body.cell_id,
                MetricEntry.entry_date == body.date,
            )
        )
    )
    entry = existing.scalar_one_or_none()
    is_new = entry is None

    if entry:
        entry.actual_value = body.actual_value
        entry.weight_value = body.weight_value
        entry.status = status
        entry.notes = body.notes
    else:
        entry = MetricEntry(
            metric_id=metric.id,
            scope_type="cell",
            scope_id=body.cell_id,
            entry_date=body.date,
            actual_value=body.actual_value,
            weight_value=body.weight_value,
            status=status,
            notes=body.notes,
            entered_by=current_user.id,
        )
        db.add(entry)

    return entry, is_new


@router.post("/entries", response_model=KPIEntryResponse)
async def create_or_update_entry(
    body: KPIEntryCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not await validate_cell_access(db, current_user, body.cell_id):
        raise HTTPException(status_code=403, detail="You don't have access to enter data for this cell")

    metric = await _resolve_metric(db, body)

    # Get target
    target_result = await db.execute(
        select(MetricTarget).where(
            and_(
                MetricTarget.metric_id == metric.id,
                MetricTarget.scope_type == "cell",
                MetricTarget.scope_id == body.cell_id,
            )
        )
    )
    target = target_result.scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="No target configured for this cell/metric")

    entry, is_new = await _upsert_metric_entry(db, body, metric, target, current_user)
    await db.flush()

    # Invalidate rollup cache for ancestor scopes
    await invalidate_rollup_cache(db, body.cell_id, body.date, metric.id)

    # Get category for changelog
    cat_result = await db.execute(select(KPICategory).where(KPICategory.id == metric.category_id))
    cat = cat_result.scalar_one_or_none()
    cat_code = cat.short_code if cat else metric.short_code

    await log_change(db, current_user.id, "created" if is_new else "updated",
                     "kpi_entry", entry.id,
                     f"{cat_code} {body.date}",
                     {"actual_value": body.actual_value, "status": entry.status})

    return KPIEntryResponse(
        date=entry.entry_date, actual=entry.actual_value,
        status=entry.status, notes=entry.notes, weight_value=entry.weight_value,
    )


@router.post("/entries/bulk", response_model=list[KPIEntryResponse])
async def bulk_create_entries(
    entries: list[KPIEntryCreate],
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create or update multiple metric entries at once."""
    if len(entries) > 50:
        raise HTTPException(status_code=400, detail="Max 50 entries per bulk request")

    results = []
    for body in entries:
        if not await validate_cell_access(db, current_user, body.cell_id):
            raise HTTPException(status_code=403, detail=f"No access to cell {body.cell_id}")

        metric = await _resolve_metric(db, body)

        target_result = await db.execute(
            select(MetricTarget).where(
                and_(
                    MetricTarget.metric_id == metric.id,
                    MetricTarget.scope_type == "cell",
                    MetricTarget.scope_id == body.cell_id,
                )
            )
        )
        target = target_result.scalar_one_or_none()
        if not target:
            raise HTTPException(status_code=404, detail=f"No target for cell {body.cell_id} / metric {metric.short_code}")

        entry, is_new = await _upsert_metric_entry(db, body, metric, target, current_user)
        await db.flush()
        await invalidate_rollup_cache(db, body.cell_id, body.date, metric.id)

        cat_result = await db.execute(select(KPICategory).where(KPICategory.id == metric.category_id))
        cat = cat_result.scalar_one_or_none()
        cat_code = cat.short_code if cat else metric.short_code

        await log_change(db, current_user.id, "created" if is_new else "updated",
                         "kpi_entry", entry.id, f"{cat_code} {body.date}",
                         {"actual_value": body.actual_value, "status": entry.status})

        results.append(KPIEntryResponse(
            date=entry.entry_date, actual=entry.actual_value,
            status=entry.status, notes=entry.notes, weight_value=entry.weight_value,
        ))

    return results


@router.get("/data-entry/{cell_id}", response_model=DataEntryFormResponse)
async def get_data_entry(
    cell_id: UUID,
    entry_date: str = Query(description="YYYY-MM-DD format"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get data entry form for a cell on a specific date."""
    try:
        d = date.fromisoformat(entry_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format, use YYYY-MM-DD")

    try:
        return await get_data_entry_form(db, cell_id, d)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/data-entry", response_model=list[KPIEntryResponse])
async def submit_data_entry(
    entries: list[KPIEntryCreate],
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Submit all metric entries for a cell on a given date (data entry page)."""
    if len(entries) > 20:
        raise HTTPException(status_code=400, detail="Max 20 entries per data entry submission")

    results = []
    for body in entries:
        if not await validate_cell_access(db, current_user, body.cell_id):
            raise HTTPException(status_code=403, detail=f"No access to cell {body.cell_id}")

        metric = await _resolve_metric(db, body)

        target_result = await db.execute(
            select(MetricTarget).where(
                and_(
                    MetricTarget.metric_id == metric.id,
                    MetricTarget.scope_type == "cell",
                    MetricTarget.scope_id == body.cell_id,
                )
            )
        )
        target = target_result.scalar_one_or_none()
        if not target:
            raise HTTPException(status_code=404, detail=f"No target for metric {metric.short_code}")

        entry, is_new = await _upsert_metric_entry(db, body, metric, target, current_user)
        await db.flush()
        await invalidate_rollup_cache(db, body.cell_id, body.date, metric.id)

        await log_change(db, current_user.id, "created" if is_new else "updated",
                         "kpi_entry", entry.id, f"{metric.short_code} {body.date}",
                         {"actual_value": body.actual_value, "status": entry.status})

        results.append(KPIEntryResponse(
            date=entry.entry_date, actual=entry.actual_value,
            status=entry.status, notes=entry.notes, weight_value=entry.weight_value,
        ))

    return results
