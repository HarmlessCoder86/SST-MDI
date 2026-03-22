from uuid import UUID
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.user import User, UserRole
from app.models.org import Organization, Region, Facility, Department, Cell


def require_role(*roles: UserRole):
    """Dependency factory: raises 403 if user doesn't have one of the required roles."""
    def checker(current_user: User) -> User:
        if current_user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return current_user
    return checker


async def resolve_scope_to_cell_ids(db: AsyncSession, scope_type: str | None, scope_id: UUID | None) -> list[UUID]:
    """Resolve a scope to the list of cell IDs it covers."""
    if scope_type is None:
        # Admin — all cells
        result = await db.execute(select(Cell.id))
        return [row[0] for row in result.all()]

    if scope_type == "organization":
        result = await db.execute(
            select(Cell.id)
            .join(Department, Cell.department_id == Department.id)
            .join(Facility, Department.facility_id == Facility.id)
            .join(Region, Facility.region_id == Region.id)
            .where(Region.organization_id == scope_id)
        )
        return [row[0] for row in result.all()]

    if scope_type == "region":
        result = await db.execute(
            select(Cell.id)
            .join(Department, Cell.department_id == Department.id)
            .join(Facility, Department.facility_id == Facility.id)
            .where(Facility.region_id == scope_id)
        )
        return [row[0] for row in result.all()]

    if scope_type == "facility":
        result = await db.execute(
            select(Cell.id)
            .join(Department, Cell.department_id == Department.id)
            .where(Department.facility_id == scope_id)
        )
        return [row[0] for row in result.all()]

    if scope_type == "department":
        result = await db.execute(
            select(Cell.id).where(Cell.department_id == scope_id)
        )
        return [row[0] for row in result.all()]

    if scope_type == "cell":
        return [scope_id]

    return []


async def get_user_cell_ids(db: AsyncSession, user: User) -> list[UUID]:
    """Get all cell IDs a user has access to based on role and scope."""
    if user.role == UserRole.ADMIN:
        result = await db.execute(select(Cell.id))
        return [row[0] for row in result.all()]
    return await resolve_scope_to_cell_ids(db, user.scope_type, user.scope_id)


async def get_user_accessible_entities(db: AsyncSession, user: User) -> dict[str, list[UUID]]:
    """Get all entity IDs a user can access, keyed by entity type."""
    result = {
        "organizations": [],
        "regions": [],
        "facilities": [],
        "departments": [],
        "cells": [],
    }

    if user.role == UserRole.ADMIN or user.scope_type is None:
        # Full access
        for model, key in [
            (Organization, "organizations"), (Region, "regions"),
            (Facility, "facilities"), (Department, "departments"), (Cell, "cells"),
        ]:
            rows = await db.execute(select(model.id))
            result[key] = [r[0] for r in rows.all()]
        return result

    scope_type = user.scope_type
    scope_id = user.scope_id

    if scope_type == "organization":
        result["organizations"] = [scope_id]
        rows = await db.execute(select(Region.id).where(Region.organization_id == scope_id))
        result["regions"] = [r[0] for r in rows.all()]
        rows = await db.execute(
            select(Facility.id).join(Region).where(Region.organization_id == scope_id)
        )
        result["facilities"] = [r[0] for r in rows.all()]
        rows = await db.execute(
            select(Department.id).join(Facility).join(Region).where(Region.organization_id == scope_id)
        )
        result["departments"] = [r[0] for r in rows.all()]
        result["cells"] = await resolve_scope_to_cell_ids(db, scope_type, scope_id)

    elif scope_type == "region":
        # Find parent org
        row = await db.execute(select(Region.organization_id).where(Region.id == scope_id))
        org_id = row.scalar_one_or_none()
        if org_id:
            result["organizations"] = [org_id]
        result["regions"] = [scope_id]
        rows = await db.execute(select(Facility.id).where(Facility.region_id == scope_id))
        result["facilities"] = [r[0] for r in rows.all()]
        rows = await db.execute(
            select(Department.id).join(Facility).where(Facility.region_id == scope_id)
        )
        result["departments"] = [r[0] for r in rows.all()]
        result["cells"] = await resolve_scope_to_cell_ids(db, scope_type, scope_id)

    elif scope_type == "facility":
        # Find parents
        row = await db.execute(
            select(Facility.region_id, Region.organization_id)
            .join(Region).where(Facility.id == scope_id)
        )
        parent = row.one_or_none()
        if parent:
            result["organizations"] = [parent[1]]
            result["regions"] = [parent[0]]
        result["facilities"] = [scope_id]
        rows = await db.execute(select(Department.id).where(Department.facility_id == scope_id))
        result["departments"] = [r[0] for r in rows.all()]
        result["cells"] = await resolve_scope_to_cell_ids(db, scope_type, scope_id)

    elif scope_type == "department":
        # Find parents
        row = await db.execute(
            select(Department.facility_id, Facility.region_id, Region.organization_id)
            .join(Facility, Department.facility_id == Facility.id)
            .join(Region, Facility.region_id == Region.id)
            .where(Department.id == scope_id)
        )
        parent = row.one_or_none()
        if parent:
            result["organizations"] = [parent[2]]
            result["regions"] = [parent[1]]
            result["facilities"] = [parent[0]]
        result["departments"] = [scope_id]
        result["cells"] = await resolve_scope_to_cell_ids(db, scope_type, scope_id)

    elif scope_type == "cell":
        # Find parents
        row = await db.execute(
            select(
                Cell.department_id, Department.facility_id,
                Facility.region_id, Region.organization_id
            )
            .join(Department, Cell.department_id == Department.id)
            .join(Facility, Department.facility_id == Facility.id)
            .join(Region, Facility.region_id == Region.id)
            .where(Cell.id == scope_id)
        )
        parent = row.one_or_none()
        if parent:
            result["organizations"] = [parent[3]]
            result["regions"] = [parent[2]]
            result["facilities"] = [parent[1]]
            result["departments"] = [parent[0]]
        result["cells"] = [scope_id]

    return result


async def check_cell_access(db: AsyncSession, user: User, cell_id: UUID) -> None:
    """Raise 403 if user cannot access the given cell."""
    allowed = await get_user_cell_ids(db, user)
    if cell_id not in allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No access to this cell")


async def check_management_access(db: AsyncSession, user: User, entity_type: str, entity_id: UUID) -> None:
    """Raise 403 if user cannot manage (edit/delete) the given entity.

    Admin: can manage everything.
    VP: can manage within their organization.
    Director: can manage within their region (facility/department/cell).
    """
    if user.role == UserRole.ADMIN:
        return

    if user.role == UserRole.VP:
        await check_scope_access(db, user, entity_type, entity_id)
        return

    if user.role == UserRole.DIRECTOR:
        # Directors can manage facility, department, cell within their region
        if entity_type in ("facility", "department", "cell"):
            await check_scope_access(db, user, entity_type, entity_id)
            return
        # Directors cannot manage orgs or regions (even their own)
        if entity_type == "region" and entity_id == user.scope_id:
            # Allow renaming their own region
            return

    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"Cannot manage this {entity_type}")


async def check_parent_management_access(db: AsyncSession, user: User, parent_type: str, parent_id: UUID) -> None:
    """Check if user can create children under a parent entity."""
    if user.role == UserRole.ADMIN:
        return

    if user.role == UserRole.VP:
        # VP can create under anything in their org
        await check_scope_access(db, user, parent_type, parent_id)
        return

    if user.role == UserRole.DIRECTOR:
        # Director can create under their region or anything below it
        if parent_type == "region" and parent_id == user.scope_id:
            return
        if parent_type in ("facility", "department"):
            await check_scope_access(db, user, parent_type, parent_id)
            return

    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot create entities here")


async def check_scope_access(db: AsyncSession, user: User, entity_type: str, entity_id: UUID) -> None:
    """Raise 403 if user cannot access the given entity."""
    accessible = await get_user_accessible_entities(db, user)
    key = entity_type + "s" if not entity_type.endswith("s") else entity_type
    # Map singular to plural
    type_map = {
        "organization": "organizations",
        "region": "regions",
        "facility": "facilities",
        "department": "departments",
        "cell": "cells",
    }
    key = type_map.get(entity_type, key)
    if entity_id not in accessible.get(key, []):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"No access to this {entity_type}")
