import api from './client'
import type { User, UserRole } from '../types'

export const getUsers = (skip = 0, limit = 50, include_archived = false) =>
  api.get<User[]>('/users', { params: { skip, limit, include_archived } }).then((r) => r.data)

export const getUser = (id: string) =>
  api.get<User>(`/users/${id}`).then((r) => r.data)

export const createUser = (data: {
  username: string
  password: string
  first_name: string
  last_name: string
  role: UserRole
  scope_type?: string | null
  scope_id?: string | null
}) => api.post<User>('/users', data).then((r) => r.data)

export const updateUser = (id: string, data: Partial<User> & { password?: string }) =>
  api.patch<User>(`/users/${id}`, data).then((r) => r.data)

export const archiveUser = (id: string) =>
  api.delete<User>(`/users/${id}`).then((r) => r.data)

export const restoreUser = (id: string) =>
  api.post<User>(`/users/${id}/restore`).then((r) => r.data)
