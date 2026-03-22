import api from './client'
import type { ChangeLogData } from '../types'

export const getChangelog = (params?: {
  entity_type?: string
  action?: string
  limit?: number
  offset?: number
}) =>
  api.get<ChangeLogData>('/changelog', { params }).then((r) => r.data)
