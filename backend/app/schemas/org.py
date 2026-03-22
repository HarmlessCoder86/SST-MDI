from pydantic import BaseModel
from uuid import UUID
from datetime import datetime


# --- Organization ---
class OrganizationCreate(BaseModel):
    name: str

class OrganizationUpdate(BaseModel):
    name: str | None = None

class OrganizationResponse(BaseModel):
    id: UUID
    name: str
    is_active: bool
    created_at: datetime
    model_config = {"from_attributes": True}


# --- Region ---
class RegionCreate(BaseModel):
    name: str
    organization_id: UUID

class RegionUpdate(BaseModel):
    name: str | None = None

class RegionResponse(BaseModel):
    id: UUID
    name: str
    organization_id: UUID
    is_active: bool
    created_at: datetime
    model_config = {"from_attributes": True}


# --- Facility ---
class FacilityCreate(BaseModel):
    name: str
    region_id: UUID

class FacilityUpdate(BaseModel):
    name: str | None = None

class FacilityResponse(BaseModel):
    id: UUID
    name: str
    region_id: UUID
    is_active: bool
    created_at: datetime
    model_config = {"from_attributes": True}


# --- Department ---
class DepartmentCreate(BaseModel):
    name: str
    facility_id: UUID

class DepartmentUpdate(BaseModel):
    name: str | None = None

class DepartmentResponse(BaseModel):
    id: UUID
    name: str
    facility_id: UUID
    is_active: bool
    created_at: datetime
    model_config = {"from_attributes": True}


# --- Cell ---
class CellCreate(BaseModel):
    name: str
    department_id: UUID
    production_volume: float = 1.0

class CellUpdate(BaseModel):
    name: str | None = None
    production_volume: float | None = None
    is_active: bool | None = None

class CellResponse(BaseModel):
    id: UUID
    name: str
    department_id: UUID
    production_volume: float = 1.0
    is_active: bool
    created_at: datetime
    model_config = {"from_attributes": True}


# --- Full hierarchy response ---
class CellBrief(BaseModel):
    id: UUID
    name: str
    production_volume: float = 1.0
    model_config = {"from_attributes": True}

class DepartmentWithCells(BaseModel):
    id: UUID
    name: str
    cells: list[CellBrief] = []
    model_config = {"from_attributes": True}

class FacilityWithDepts(BaseModel):
    id: UUID
    name: str
    departments: list[DepartmentWithCells] = []
    model_config = {"from_attributes": True}

class RegionWithFacilities(BaseModel):
    id: UUID
    name: str
    facilities: list[FacilityWithDepts] = []
    model_config = {"from_attributes": True}

class OrgHierarchy(BaseModel):
    id: UUID
    name: str
    regions: list[RegionWithFacilities] = []
    model_config = {"from_attributes": True}
