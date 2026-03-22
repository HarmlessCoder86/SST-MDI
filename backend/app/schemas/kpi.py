from pydantic import BaseModel
from uuid import UUID
from datetime import date, datetime


class KPICategoryResponse(BaseModel):
    id: UUID
    name: str
    short_code: str
    color: str
    direction: str
    sort_order: int
    is_active: bool
    model_config = {"from_attributes": True}


class KPITargetResponse(BaseModel):
    value: float
    direction: str


class KPIEntryResponse(BaseModel):
    date: date
    actual: float
    status: str
    notes: str | None = None
    weight_value: float | None = None


class KPICategorySummary(BaseModel):
    total_days: int
    green: int
    red: int
    pct_on_target: int


class BoardMetricInfo(BaseModel):
    metric_id: UUID
    metric_name: str
    short_code: str
    is_primary: bool
    direction: str
    unit: str
    weight_label: str | None = None
    weight_unit: str | None = None
    target: KPITargetResponse
    entries: list[KPIEntryResponse]
    summary: KPICategorySummary


class KPIBoardCategory(BaseModel):
    id: UUID
    key: str
    label: str
    color: str
    direction: str
    metrics: list[BoardMetricInfo] = []
    # Convenience fields from primary metric (backward compat)
    metric_id: UUID | None = None
    weight_label: str | None = None
    weight_unit: str | None = None
    target: KPITargetResponse
    entries: list[KPIEntryResponse]
    summary: KPICategorySummary


class CellInfo(BaseModel):
    id: UUID
    name: str
    department: str
    facility: str


class KPIBoardResponse(BaseModel):
    cell: CellInfo
    categories: list[KPIBoardCategory]


class KPIActionItem(BaseModel):
    category_key: str
    category_label: str
    category_color: str
    date: date
    day: int
    actual: float
    target: float
    status: str


class KPIActionsResponse(BaseModel):
    items: list[KPIActionItem]


class ScopeInfo(BaseModel):
    id: UUID
    name: str
    scope_type: str
    child_count: int


class ScopeChildInfo(BaseModel):
    id: UUID
    name: str
    scope_type: str


class ScopeBoardResponse(BaseModel):
    scope: ScopeInfo
    categories: list[KPIBoardCategory]
    children: list[ScopeChildInfo]


class BreakdownChild(BaseModel):
    scope_id: UUID
    scope_type: str
    name: str
    actual_value: float | None = None
    weight_value: float | None = None
    status: str | None = None


class BreakdownResponse(BaseModel):
    date: date
    metric_name: str
    metric_short_code: str
    rolled_up_value: float
    children: list[BreakdownChild]


class KPIEntryCreate(BaseModel):
    cell_id: UUID
    metric_id: UUID | None = None       # preferred (new system)
    category_id: UUID | None = None     # deprecated fallback (legacy)
    date: date
    actual_value: float
    weight_value: float | None = None
    notes: str | None = None


# --- Metric Definition schemas ---
class MetricDefinitionCreate(BaseModel):
    name: str
    short_code: str
    category_id: UUID
    direction: str = "higher_is_better"
    unit: str = "%"
    applies_to_cell: bool = True
    applies_to_department: bool = False
    applies_to_facility: bool = False
    applies_to_region: bool = False
    applies_to_organization: bool = False
    formula: str | None = None
    rollup_method: str = "weighted_avg"
    sort_order: int = 0
    is_primary: bool = False
    operational_definition: str | None = None
    weight_label: str | None = None
    weight_unit: str | None = None


class MetricDefinitionUpdate(BaseModel):
    name: str | None = None
    direction: str | None = None
    unit: str | None = None
    applies_to_cell: bool | None = None
    applies_to_department: bool | None = None
    applies_to_facility: bool | None = None
    applies_to_region: bool | None = None
    applies_to_organization: bool | None = None
    formula: str | None = None
    rollup_method: str | None = None
    sort_order: int | None = None
    is_primary: bool | None = None
    is_active: bool | None = None
    operational_definition: str | None = None
    weight_label: str | None = None
    weight_unit: str | None = None


class MetricDefinitionResponse(BaseModel):
    id: UUID
    name: str
    short_code: str
    category_id: UUID
    category_name: str | None = None
    direction: str
    unit: str
    applies_to_cell: bool
    applies_to_department: bool
    applies_to_facility: bool
    applies_to_region: bool
    applies_to_organization: bool
    formula: str | None
    operational_definition: str | None = None
    is_primary: bool
    rollup_method: str
    sort_order: int
    is_active: bool
    weight_label: str | None = None
    weight_unit: str | None = None
    created_at: datetime
    model_config = {"from_attributes": True}


class MetricTargetCreate(BaseModel):
    metric_id: UUID
    scope_type: str
    scope_id: UUID
    target_value: float
    threshold_yellow: float = 0
    threshold_red: float = 0
    effective_from: date


class MetricTargetResponse(BaseModel):
    id: UUID
    metric_id: UUID
    scope_type: str
    scope_id: UUID
    target_value: float
    threshold_yellow: float
    threshold_red: float
    effective_from: date
    effective_to: date | None
    model_config = {"from_attributes": True}


class FormulaValidation(BaseModel):
    formula: str
    is_valid: bool
    error: str | None = None
    referenced_metrics: list[str] = []


# --- Rollup Override schemas ---
class RollupOverrideCreate(BaseModel):
    source_scope_type: str
    source_scope_id: UUID
    target_scope_type: str
    target_scope_id: UUID


class RollupOverrideResponse(BaseModel):
    id: UUID
    source_scope_type: str
    source_scope_id: UUID
    source_name: str = ""
    target_scope_type: str
    target_scope_id: UUID
    target_name: str = ""
    created_by: UUID
    created_at: datetime
    model_config = {"from_attributes": True}


class LinkageMapNode(BaseModel):
    id: UUID
    name: str
    scope_type: str
    children: list['LinkageMapNode'] = []
    override_to: RollupOverrideResponse | None = None
    overridden_from: list[RollupOverrideResponse] = []


# --- Data Entry page schemas ---
class DataEntryMetric(BaseModel):
    metric_id: UUID
    metric_name: str
    short_code: str
    category_key: str
    category_color: str
    unit: str
    direction: str
    weight_label: str | None = None
    weight_unit: str | None = None
    current_value: float | None = None
    current_weight: float | None = None
    current_notes: str | None = None
    target_value: float | None = None
    threshold_yellow: float | None = None
    threshold_red: float | None = None


class DataEntryFormResponse(BaseModel):
    cell: CellInfo
    date: date
    metrics: list[DataEntryMetric]
