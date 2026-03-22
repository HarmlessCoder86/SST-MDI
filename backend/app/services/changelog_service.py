"""Changelog service: logs all admin actions for audit trail."""
from uuid import UUID
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.changelog import ChangeLog


async def log_change(
    db: AsyncSession,
    user_id: UUID,
    action: str,
    entity_type: str,
    entity_id: UUID,
    entity_name: str,
    details: dict | None = None,
):
    """Log a change to the audit trail. Runs within the caller's transaction."""
    entry = ChangeLog(
        user_id=user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        entity_name=entity_name,
        details=details,
    )
    db.add(entry)
