import api from './client'
import type {
  Organization, Region, Facility, Department, Cell, OrgHierarchy,
} from '../types'

export const getHierarchy = () =>
  api.get<OrgHierarchy[]>('/org/hierarchy').then((r) => r.data)

export const getOrganizations = () =>
  api.get<Organization[]>('/org/organizations').then((r) => r.data)

export const createOrganization = (name: string) =>
  api.post<Organization>('/org/organizations', { name }).then((r) => r.data)

export const updateOrganization = (id: string, data: { name?: string }) =>
  api.patch<Organization>(`/org/organizations/${id}`, data).then((r) => r.data)

export const deleteOrganization = (id: string) =>
  api.delete(`/org/organizations/${id}`)

export const getRegions = (orgId?: string) =>
  api.get<Region[]>('/org/regions', { params: orgId ? { organization_id: orgId } : {} }).then((r) => r.data)

export const createRegion = (name: string, organization_id: string) =>
  api.post<Region>('/org/regions', { name, organization_id }).then((r) => r.data)

export const updateRegion = (id: string, data: { name?: string }) =>
  api.patch<Region>(`/org/regions/${id}`, data).then((r) => r.data)

export const deleteRegion = (id: string) =>
  api.delete(`/org/regions/${id}`)

export const getFacilities = (regionId?: string) =>
  api.get<Facility[]>('/org/facilities', { params: regionId ? { region_id: regionId } : {} }).then((r) => r.data)

export const createFacility = (name: string, region_id: string) =>
  api.post<Facility>('/org/facilities', { name, region_id }).then((r) => r.data)

export const updateFacility = (id: string, data: { name?: string }) =>
  api.patch<Facility>(`/org/facilities/${id}`, data).then((r) => r.data)

export const deleteFacility = (id: string) =>
  api.delete(`/org/facilities/${id}`)

export const getDepartments = (facilityId?: string) =>
  api.get<Department[]>('/org/departments', { params: facilityId ? { facility_id: facilityId } : {} }).then((r) => r.data)

export const createDepartment = (name: string, facility_id: string) =>
  api.post<Department>('/org/departments', { name, facility_id }).then((r) => r.data)

export const updateDepartment = (id: string, data: { name?: string }) =>
  api.patch<Department>(`/org/departments/${id}`, data).then((r) => r.data)

export const deleteDepartment = (id: string) =>
  api.delete(`/org/departments/${id}`)

export const getCells = (departmentId?: string) =>
  api.get<Cell[]>('/org/cells', { params: departmentId ? { department_id: departmentId } : {} }).then((r) => r.data)

export const createCell = (name: string, department_id: string) =>
  api.post<Cell>('/org/cells', { name, department_id }).then((r) => r.data)

export const updateCell = (id: string, data: { name?: string; production_volume?: number }) =>
  api.patch<Cell>(`/org/cells/${id}`, data).then((r) => r.data)

export const deleteCell = (id: string) =>
  api.delete(`/org/cells/${id}`)
