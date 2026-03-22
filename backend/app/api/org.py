from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.database import get_db
from app.models.user import User, UserRole
from app.models.org import Organization, Region, Facility, Department, Cell
from app.schemas.org import (
    OrganizationCreate, OrganizationUpdate, OrganizationResponse,
    RegionCreate, RegionUpdate, RegionResponse,
    FacilityCreate, FacilityUpdate, FacilityResponse,
    DepartmentCreate, DepartmentUpdate, DepartmentResponse,
    CellCreate, CellUpdate, CellResponse,
    OrgHierarchy,
)
from app.dependencies import require_admin, require_org_management, get_current_user
from app.utils.permissions import (
    get_user_accessible_entities, check_management_access, check_parent_management_access,
)
from app.services.changelog_service import log_change

router = APIRouter(prefix="/org", tags=["organization"])


# --- Helpers ---
async def _check_no_scoped_users(db: AsyncSession, scope_type: str, scope_id: UUID):
    """Prevent deleting entities that users are scoped to."""
    from app.models.user import User as UserModel
    result = await db.execute(
        select(UserModel.id).where(UserModel.scope_type == scope_type, UserModel.scope_id == scope_id).limit(1)
    )
    if result.scalar_one_or_none():
        raise HTTPException(status_code=409, detail=f"Cannot delete: users are assigned to this {scope_type}")


# --- Full hierarchy (filtered by user scope) ---
@router.get("/hierarchy", response_model=list[OrgHierarchy])
async def get_hierarchy(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Organization)
        .options(
            selectinload(Organization.regions)
            .selectinload(Region.facilities)
            .selectinload(Facility.departments)
            .selectinload(Department.cells)
        )
    )
    orgs = result.scalars().unique().all()

    # Admin and VP see everything
    if current_user.role in (UserRole.ADMIN, UserRole.VP):
        return [OrgHierarchy.model_validate(o) for o in orgs]

    # For scoped users, filter the hierarchy
    accessible = await get_user_accessible_entities(db, current_user)

    filtered_orgs = []
    for org in orgs:
        if org.id not in accessible["organizations"]:
            continue
        org_data = OrgHierarchy.model_validate(org)
        org_data.regions = [
            _filter_region(r, accessible)
            for r in org_data.regions
            if r.id in accessible["regions"]
        ]
        filtered_orgs.append(org_data)
    return filtered_orgs


def _filter_region(region, accessible):
    region.facilities = [
        _filter_facility(f, accessible)
        for f in region.facilities
        if f.id in accessible["facilities"]
    ]
    return region


def _filter_facility(facility, accessible):
    facility.departments = [
        _filter_department(d, accessible)
        for d in facility.departments
        if d.id in accessible["departments"]
    ]
    return facility


def _filter_department(dept, accessible):
    dept.cells = [c for c in dept.cells if c.id in accessible["cells"]]
    return dept


# --- Organizations ---
@router.post("/organizations", response_model=OrganizationResponse, status_code=201)
async def create_organization(body: OrganizationCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_admin)):
    org = Organization(name=body.name)
    db.add(org)
    await db.flush()
    await log_change(db, current_user.id, "created", "organization", org.id, org.name)
    return OrganizationResponse.model_validate(org)


@router.patch("/organizations/{org_id}", response_model=OrganizationResponse)
async def update_organization(org_id: UUID, body: OrganizationUpdate, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_admin)):
    result = await db.execute(select(Organization).where(Organization.id == org_id))
    org = result.scalar_one_or_none()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    old_name = org.name
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(org, field, value)
    await db.flush()
    await log_change(db, current_user.id, "updated", "organization", org.id, org.name, {"name": {"old": old_name, "new": org.name}})
    return OrganizationResponse.model_validate(org)


@router.delete("/organizations/{org_id}", status_code=204)
async def delete_organization(org_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_admin)):
    result = await db.execute(select(Organization).where(Organization.id == org_id))
    org = result.scalar_one_or_none()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    await _check_no_scoped_users(db, "organization", org_id)
    org_name = org.name
    await db.delete(org)
    await db.flush()
    await log_change(db, current_user.id, "deleted", "organization", org_id, org_name)


@router.get("/organizations", response_model=list[OrganizationResponse])
async def list_organizations(db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    result = await db.execute(select(Organization).order_by(Organization.name))
    return [OrganizationResponse.model_validate(o) for o in result.scalars().all()]


# --- Regions ---
@router.post("/regions", response_model=RegionResponse, status_code=201)
async def create_region(body: RegionCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_parent_management_access(db, current_user, "organization", body.organization_id)
    region = Region(name=body.name, organization_id=body.organization_id)
    db.add(region)
    await db.flush()
    await log_change(db, current_user.id, "created", "region", region.id, region.name)
    return RegionResponse.model_validate(region)


@router.patch("/regions/{region_id}", response_model=RegionResponse)
async def update_region(region_id: UUID, body: RegionUpdate, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_management_access(db, current_user, "region", region_id)
    result = await db.execute(select(Region).where(Region.id == region_id))
    region = result.scalar_one_or_none()
    if not region:
        raise HTTPException(status_code=404, detail="Region not found")
    old_name = region.name
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(region, field, value)
    await db.flush()
    await log_change(db, current_user.id, "updated", "region", region.id, region.name, {"name": {"old": old_name, "new": region.name}})
    return RegionResponse.model_validate(region)


@router.delete("/regions/{region_id}", status_code=204)
async def delete_region(region_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    if current_user.role == UserRole.DIRECTOR:
        raise HTTPException(status_code=403, detail="Directors cannot delete regions")
    await check_management_access(db, current_user, "region", region_id)
    result = await db.execute(select(Region).where(Region.id == region_id))
    region = result.scalar_one_or_none()
    if not region:
        raise HTTPException(status_code=404, detail="Region not found")
    await _check_no_scoped_users(db, "region", region_id)
    region_name = region.name
    await db.delete(region)
    await db.flush()
    await log_change(db, current_user.id, "deleted", "region", region_id, region_name)


@router.get("/regions", response_model=list[RegionResponse])
async def list_regions(organization_id: UUID | None = None, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    q = select(Region).order_by(Region.name)
    if organization_id:
        q = q.where(Region.organization_id == organization_id)
    result = await db.execute(q)
    return [RegionResponse.model_validate(r) for r in result.scalars().all()]


# --- Facilities ---
@router.post("/facilities", response_model=FacilityResponse, status_code=201)
async def create_facility(body: FacilityCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_parent_management_access(db, current_user, "region", body.region_id)
    fac = Facility(name=body.name, region_id=body.region_id)
    db.add(fac)
    await db.flush()
    await log_change(db, current_user.id, "created", "facility", fac.id, fac.name)
    return FacilityResponse.model_validate(fac)


@router.patch("/facilities/{facility_id}", response_model=FacilityResponse)
async def update_facility(facility_id: UUID, body: FacilityUpdate, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_management_access(db, current_user, "facility", facility_id)
    result = await db.execute(select(Facility).where(Facility.id == facility_id))
    fac = result.scalar_one_or_none()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")
    old_name = fac.name
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(fac, field, value)
    await db.flush()
    await log_change(db, current_user.id, "updated", "facility", fac.id, fac.name, {"name": {"old": old_name, "new": fac.name}})
    return FacilityResponse.model_validate(fac)


@router.delete("/facilities/{facility_id}", status_code=204)
async def delete_facility(facility_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_management_access(db, current_user, "facility", facility_id)
    result = await db.execute(select(Facility).where(Facility.id == facility_id))
    fac = result.scalar_one_or_none()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")
    await _check_no_scoped_users(db, "facility", facility_id)
    fac_name = fac.name
    await db.delete(fac)
    await db.flush()
    await log_change(db, current_user.id, "deleted", "facility", facility_id, fac_name)


@router.get("/facilities", response_model=list[FacilityResponse])
async def list_facilities(region_id: UUID | None = None, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    q = select(Facility).order_by(Facility.name)
    if region_id:
        q = q.where(Facility.region_id == region_id)
    result = await db.execute(q)
    return [FacilityResponse.model_validate(f) for f in result.scalars().all()]


# --- Departments ---
@router.post("/departments", response_model=DepartmentResponse, status_code=201)
async def create_department(body: DepartmentCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_parent_management_access(db, current_user, "facility", body.facility_id)
    dept = Department(name=body.name, facility_id=body.facility_id)
    db.add(dept)
    await db.flush()
    await log_change(db, current_user.id, "created", "department", dept.id, dept.name)
    return DepartmentResponse.model_validate(dept)


@router.patch("/departments/{dept_id}", response_model=DepartmentResponse)
async def update_department(dept_id: UUID, body: DepartmentUpdate, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_management_access(db, current_user, "department", dept_id)
    result = await db.execute(select(Department).where(Department.id == dept_id))
    dept = result.scalar_one_or_none()
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found")
    old_name = dept.name
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(dept, field, value)
    await db.flush()
    await log_change(db, current_user.id, "updated", "department", dept.id, dept.name, {"name": {"old": old_name, "new": dept.name}})
    return DepartmentResponse.model_validate(dept)


@router.delete("/departments/{dept_id}", status_code=204)
async def delete_department(dept_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_management_access(db, current_user, "department", dept_id)
    result = await db.execute(select(Department).where(Department.id == dept_id))
    dept = result.scalar_one_or_none()
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found")
    await _check_no_scoped_users(db, "department", dept_id)
    dept_name = dept.name
    await db.delete(dept)
    await db.flush()
    await log_change(db, current_user.id, "deleted", "department", dept_id, dept_name)


@router.get("/departments", response_model=list[DepartmentResponse])
async def list_departments(facility_id: UUID | None = None, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    q = select(Department).order_by(Department.name)
    if facility_id:
        q = q.where(Department.facility_id == facility_id)
    result = await db.execute(q)
    return [DepartmentResponse.model_validate(d) for d in result.scalars().all()]


# --- Cells ---
@router.post("/cells", response_model=CellResponse, status_code=201)
async def create_cell(body: CellCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_parent_management_access(db, current_user, "department", body.department_id)
    cell = Cell(name=body.name, department_id=body.department_id, production_volume=body.production_volume)
    db.add(cell)
    await db.flush()
    await log_change(db, current_user.id, "created", "cell", cell.id, cell.name)
    return CellResponse.model_validate(cell)


@router.patch("/cells/{cell_id}", response_model=CellResponse)
async def update_cell(cell_id: UUID, body: CellUpdate, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_management_access(db, current_user, "cell", cell_id)
    result = await db.execute(select(Cell).where(Cell.id == cell_id))
    cell = result.scalar_one_or_none()
    if not cell:
        raise HTTPException(status_code=404, detail="Cell not found")
    old_name = cell.name
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(cell, field, value)
    await db.flush()
    await log_change(db, current_user.id, "updated", "cell", cell.id, cell.name, {"name": {"old": old_name, "new": cell.name}})
    return CellResponse.model_validate(cell)


@router.delete("/cells/{cell_id}", status_code=204)
async def delete_cell(cell_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(require_org_management)):
    await check_management_access(db, current_user, "cell", cell_id)
    result = await db.execute(select(Cell).where(Cell.id == cell_id))
    cell = result.scalar_one_or_none()
    if not cell:
        raise HTTPException(status_code=404, detail="Cell not found")
    await _check_no_scoped_users(db, "cell", cell_id)
    cell_name = cell.name
    await db.delete(cell)
    await db.flush()
    await log_change(db, current_user.id, "deleted", "cell", cell_id, cell_name)


@router.get("/cells", response_model=list[CellResponse])
async def list_cells(department_id: UUID | None = None, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    q = select(Cell).order_by(Cell.name)
    if department_id:
        q = q.where(Cell.department_id == department_id)
    result = await db.execute(q)
    return [CellResponse.model_validate(c) for c in result.scalars().all()]
