export type UserRole = 'admin' | 'vp' | 'director' | 'superintendent' | 'manager' | 'supervisor' | 'operator'

export interface User {
  id: string
  username: string
  first_name: string
  last_name: string
  role: UserRole
  is_active: boolean
  scope_type: string | null
  scope_id: string | null
  scope_name: string | null
  archived_at: string | null
  created_at: string
}

// --- Changelog types ---
export interface ChangeLogEntry {
  id: string
  timestamp: string
  user_id: string
  user_name: string
  action: string
  entity_type: string
  entity_id: string
  entity_name: string
  details: Record<string, unknown> | null
}

export interface ChangeLogData {
  items: ChangeLogEntry[]
  total: number
}

export interface TokenResponse {
  access_token: string
  refresh_token: string
  token_type: string
  user: User
}

export interface Organization {
  id: string
  name: string
  is_active: boolean
  created_at: string
}

export interface Region {
  id: string
  name: string
  organization_id: string
  is_active: boolean
  created_at: string
}

export interface Facility {
  id: string
  name: string
  region_id: string
  is_active: boolean
  created_at: string
}

export interface Department {
  id: string
  name: string
  facility_id: string
  is_active: boolean
  created_at: string
}

export interface Cell {
  id: string
  name: string
  department_id: string
  production_volume: number
  is_active: boolean
  created_at: string
}

export interface CellBrief {
  id: string
  name: string
  production_volume: number
}

export interface DepartmentWithCells {
  id: string
  name: string
  cells: CellBrief[]
}

export interface FacilityWithDepts {
  id: string
  name: string
  departments: DepartmentWithCells[]
}

export interface RegionWithFacilities {
  id: string
  name: string
  facilities: FacilityWithDepts[]
}

export interface OrgHierarchy {
  id: string
  name: string
  regions: RegionWithFacilities[]
}

// --- Role display config ---
export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  vp: 'VP',
  director: 'Director',
  superintendent: 'Superintendent',
  manager: 'Manager',
  supervisor: 'Supervisor',
  operator: 'Operator',
}

export const ROLE_SCOPE_TYPE: Record<UserRole, string | null> = {
  admin: null,
  vp: 'organization',
  director: 'region',
  superintendent: 'facility',
  manager: 'department',
  supervisor: 'cell',
  operator: 'cell',
}

// --- KPI Board types ---
export interface KPITarget {
  value: number
  direction: string
}

export interface KPIEntry {
  date: string
  actual: number
  status: 'green' | 'red'
  notes: string | null
  weight_value?: number | null
}

export interface KPICategorySummary {
  total_days: number
  green: number
  red: number
  pct_on_target: number
}

export interface BoardMetricInfo {
  metric_id: string
  metric_name: string
  short_code: string
  is_primary: boolean
  direction: string
  unit: string
  weight_label: string | null
  weight_unit: string | null
  target: KPITarget
  entries: KPIEntry[]
  summary: KPICategorySummary
}

export interface KPIBoardCategory {
  id: string
  key: string
  label: string
  color: string
  direction: string
  metrics?: BoardMetricInfo[]
  metric_id?: string
  weight_label?: string
  weight_unit?: string
  target: KPITarget
  entries: KPIEntry[]
  summary: KPICategorySummary
}

// --- Data Entry types ---
export interface DataEntryMetric {
  metric_id: string
  metric_name: string
  short_code: string
  category_key: string
  category_color: string
  unit: string
  direction: string
  weight_label: string | null
  weight_unit: string | null
  current_value: number | null
  current_weight: number | null
  current_notes: string | null
  target_value: number | null
  threshold_yellow: number | null
  threshold_red: number | null
}

export interface DataEntryFormData {
  cell: CellInfo
  date: string
  metrics: DataEntryMetric[]
}

export interface CellInfo {
  id: string
  name: string
  department: string
  facility: string
}

export interface KPIBoardData {
  cell: CellInfo
  categories: KPIBoardCategory[]
}

export interface KPIActionItem {
  category_key: string
  category_label: string
  category_color: string
  date: string
  day: number
  actual: number
  target: number
  status: 'green' | 'red'
}

export interface KPIActionsData {
  items: KPIActionItem[]
}

// --- Scope Board types ---
export interface ScopeInfo {
  id: string
  name: string
  scope_type: string
  child_count: number
}

export interface ScopeChildInfo {
  id: string
  name: string
  scope_type: string
}

export interface ScopeBoardData {
  scope: ScopeInfo
  categories: KPIBoardCategory[]
  children: ScopeChildInfo[]
}
