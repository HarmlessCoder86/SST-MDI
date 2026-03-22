import api from './client'
import type { KPIBoardData, KPIActionsData, ScopeBoardData, DataEntryFormData } from '../types'

export const getBoard = (cellId: string, month?: string) =>
  api.get<KPIBoardData>(`/kpi/board/${cellId}`, { params: month ? { month } : {} }).then((r) => r.data)

export const getBoardActions = (cellId: string, month?: string) =>
  api.get<KPIActionsData>(`/kpi/board/${cellId}/actions`, { params: month ? { month } : {} }).then((r) => r.data)

export const getScopeBoard = (scopeType: string, scopeId: string, month?: string) =>
  api.get<ScopeBoardData>(`/kpi/board/scope/${scopeType}/${scopeId}`, { params: month ? { month } : {} }).then((r) => r.data)

export const getScopeBoardActions = (scopeType: string, scopeId: string, month?: string) =>
  api.get<KPIActionsData>(`/kpi/board/scope/${scopeType}/${scopeId}/actions`, { params: month ? { month } : {} }).then((r) => r.data)

export interface KPIEntryPayload {
  cell_id: string
  metric_id?: string
  category_id?: string
  date: string
  actual_value: number
  weight_value?: number
  notes?: string
}

export const createKPIEntry = (data: KPIEntryPayload) =>
  api.post('/kpi/entries', data).then((r) => r.data)

export const createBulkKPIEntries = (entries: KPIEntryPayload[]) =>
  api.post('/kpi/entries/bulk', entries).then((r) => r.data)

// --- Data Entry ---
export const getDataEntryForm = (cellId: string, entryDate: string) =>
  api.get<DataEntryFormData>(`/kpi/data-entry/${cellId}`, { params: { entry_date: entryDate } }).then((r) => r.data)

export const submitDataEntry = (entries: KPIEntryPayload[]) =>
  api.post('/kpi/data-entry', entries).then((r) => r.data)

// --- Scope Breakdown ---
export interface BreakdownChild {
  scope_id: string
  scope_type: string
  name: string
  actual_value: number | null
  weight_value: number | null
  status: string | null
}

export interface BreakdownData {
  date: string
  metric_name: string
  metric_short_code: string
  rolled_up_value: number
  children: BreakdownChild[]
}

export const getScopeBreakdown = (scopeType: string, scopeId: string, entryDate: string, metricId: string) =>
  api.get<BreakdownData>(`/kpi/board/scope/${scopeType}/${scopeId}/breakdown`, {
    params: { entry_date: entryDate, metric_id: metricId },
  }).then((r) => r.data)
