from uuid import UUID
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.models.user import User
from app.models.changelog import ChangeLog
from app.schemas.changelog import ChangeLogResponse, ChangeLogListResponse
from app.dependencies import require_changelog_access

router = APIRouter(prefix="/changelog", tags=["changelog"])


@router.get("", response_model=ChangeLogListResponse)
async def list_changelog(
    entity_type: str | None = Query(default=None),
    action: str | None = Query(default=None),
    limit: int = Query(default=50, le=200),
    offset: int = Query(default=0),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_changelog_access),
):
    # Build query
    q = select(ChangeLog, User.first_name, User.last_name).join(
        User, ChangeLog.user_id == User.id
    )
    count_q = select(func.count(ChangeLog.id))

    if entity_type:
        q = q.where(ChangeLog.entity_type == entity_type)
        count_q = count_q.where(ChangeLog.entity_type == entity_type)
    if action:
        q = q.where(ChangeLog.action == action)
        count_q = count_q.where(ChangeLog.action == action)

    # Get total count
    total_result = await db.execute(count_q)
    total = total_result.scalar() or 0

    # Get paginated results
    q = q.order_by(ChangeLog.timestamp.desc()).offset(offset).limit(limit)
    result = await db.execute(q)

    items = []
    for row in result.all():
        entry, first_name, last_name = row
        items.append(ChangeLogResponse(
            id=entry.id,
            timestamp=entry.timestamp,
            user_id=entry.user_id,
            user_name=f"{first_name} {last_name}",
            action=entry.action,
            entity_type=entry.entity_type,
            entity_id=entry.entity_id,
            entity_name=entry.entity_name,
            details=entry.details,
        ))

    return ChangeLogListResponse(items=items, total=total)
