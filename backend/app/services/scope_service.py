"""Scope-based access validation for data entry."""
from uuid import UUID
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.user import User, UserRole
from app.models.org import Cell, Department, Facility, Region


async def validate_cell_access(db: AsyncSession, user: User, cell_id: UUID) -> bool:
    """Check if the user's role/scope grants access to the given cell.

    Walks the hierarchy: Cell → Department → Facility → Region → Organization.
    """
    if user.role == UserRole.ADMIN:
        return True

    # Load the cell's ancestry
    result = await db.execute(
        select(Cell.id, Cell.department_id).where(Cell.id == cell_id)
    )
    cell_row = result.one_or_none()
    if not cell_row:
        return False

    _, dept_id = cell_row

    # Operator: only their assigned cell
    if user.role == UserRole.OPERATOR:
        return user.scope_type == "cell" and user.scope_id == cell_id

    # Supervisor: any cell in their cell's parent department
    if user.role == UserRole.SUPERVISOR:
        if user.scope_type != "cell":
            return False
        # Find supervisor's cell's department
        sup_result = await db.execute(
            select(Cell.department_id).where(Cell.id == user.scope_id)
        )
        sup_dept_id = sup_result.scalar_one_or_none()
        return sup_dept_id is not None and sup_dept_id == dept_id

    # Manager: any cell in their department
    if user.role == UserRole.MANAGER:
        return user.scope_type == "department" and user.scope_id == dept_id

    # Superintendent: any cell in their facility
    if user.role == UserRole.SUPERINTENDENT:
        if user.scope_type != "facility":
            return False
        dept_result = await db.execute(
            select(Department.facility_id).where(Department.id == dept_id)
        )
        facility_id = dept_result.scalar_one_or_none()
        return facility_id is not None and facility_id == user.scope_id

    # Director: any cell in their region
    if user.role == UserRole.DIRECTOR:
        if user.scope_type != "region":
            return False
        dept_result = await db.execute(
            select(Department.facility_id).where(Department.id == dept_id)
        )
        facility_id = dept_result.scalar_one_or_none()
        if not facility_id:
            return False
        fac_result = await db.execute(
            select(Facility.region_id).where(Facility.id == facility_id)
        )
        region_id = fac_result.scalar_one_or_none()
        return region_id is not None and region_id == user.scope_id

    # VP: any cell in their organization
    if user.role == UserRole.VP:
        if user.scope_type != "organization":
            return False
        dept_result = await db.execute(
            select(Department.facility_id).where(Department.id == dept_id)
        )
        facility_id = dept_result.scalar_one_or_none()
        if not facility_id:
            return False
        fac_result = await db.execute(
            select(Facility.region_id).where(Facility.id == facility_id)
        )
        region_id = fac_result.scalar_one_or_none()
        if not region_id:
            return False
        reg_result = await db.execute(
            select(Region.organization_id).where(Region.id == region_id)
        )
        org_id = reg_result.scalar_one_or_none()
        return org_id is not None and org_id == user.scope_id

    return False
