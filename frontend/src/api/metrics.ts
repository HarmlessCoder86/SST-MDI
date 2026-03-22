import api from './client'

export interface MetricDefinition {
  id: string
  name: string
  short_code: string
  category_id: string
  category_name: string | null
  direction: string
  unit: string
  applies_to_cell: boolean
  applies_to_department: boolean
  applies_to_facility: boolean
  applies_to_region: boolean
  applies_to_organization: boolean
  formula: string | null
  operational_definition: string | null
  is_primary: boolean
  rollup_method: string
  sort_order: number
  is_active: boolean
  weight_label: string | null
  weight_unit: string | null
  created_at: string
}

export interface MetricDefinitionCreate {
  name: string
  short_code: string
  category_id: string
  direction: string
  unit: string
  applies_to_cell: boolean
  applies_to_department: boolean
  applies_to_facility: boolean
  applies_to_region: boolean
  applies_to_organization: boolean
  formula: string | null
  rollup_method: string
  sort_order: number
  is_primary: boolean
}

export interface FormulaValidation {
  formula: string
  is_valid: boolean
  error: string | null
  referenced_metrics: string[]
}

export const getMetricDefinitions = () =>
  api.get<MetricDefinition[]>('/metrics/definitions').then((r) => r.data)

export const createMetricDefinition = (data: MetricDefinitionCreate) =>
  api.post<MetricDefinition>('/metrics/definitions', data).then((r) => r.data)

export const updateMetricDefinition = (id: string, data: Partial<MetricDefinitionCreate> & { is_active?: boolean; operational_definition?: string | null; is_primary?: boolean }) =>
  api.patch<MetricDefinition>(`/metrics/definitions/${id}`, data).then((r) => r.data)

export const validateFormula = (formula: string) =>
  api.post<FormulaValidation>('/metrics/validate-formula', { formula }).then((r) => r.data)

// --- Metric Targets ---

export interface MetricTarget {
  id: string
  metric_id: string
  scope_type: string
  scope_id: string
  target_value: number
  threshold_yellow: number
  threshold_red: number
  effective_from: string
  effective_to: string | null
}

export interface MetricTargetCreate {
  metric_id: string
  scope_type: string
  scope_id: string
  target_value: number
  effective_from: string
}

export const getMetricTargets = (metricId?: string, scopeType?: string, scopeId?: string) => {
  const params: Record<string, string> = {}
  if (metricId) params.metric_id = metricId
  if (scopeType) params.scope_type = scopeType
  if (scopeId) params.scope_id = scopeId
  return api.get<MetricTarget[]>('/metrics/targets', { params }).then((r) => r.data)
}

export const createMetricTarget = (data: MetricTargetCreate) =>
  api.post<MetricTarget>('/metrics/targets', data).then((r) => r.data)

export const updateMetricTarget = (id: string, data: Partial<MetricTargetCreate>) =>
  api.patch<MetricTarget>(`/metrics/targets/${id}`, data).then((r) => r.data)

export const deleteMetricTarget = (id: string) =>
  api.delete(`/metrics/targets/${id}`)

// --- Rollup Overrides ---

export interface RollupOverride {
  id: string
  source_scope_type: string
  source_scope_id: string
  source_name: string
  target_scope_type: string
  target_scope_id: string
  target_name: string
  created_by: string
  created_at: string
}

export interface LinkageMapNode {
  id: string
  name: string
  scope_type: string
  children: LinkageMapNode[]
  override_to: RollupOverride | null
  overridden_from: RollupOverride[]
}

export interface RollupOverrideCreate {
  source_scope_type: string
  source_scope_id: string
  target_scope_type: string
  target_scope_id: string
}

export const getLinkageMap = () =>
  api.get<LinkageMapNode[]>('/metrics/linkage-map').then((r) => r.data)

export const getRollupOverrides = () =>
  api.get<RollupOverride[]>('/metrics/rollup-overrides').then((r) => r.data)

export const createRollupOverride = (data: RollupOverrideCreate) =>
  api.post<RollupOverride>('/metrics/rollup-overrides', data).then((r) => r.data)

export const deleteRollupOverride = (id: string) =>
  api.delete(`/metrics/rollup-overrides/${id}`)
