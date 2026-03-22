import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getUsers, createUser, updateUser, archiveUser, restoreUser } from '../../api/users'
import { getHierarchy } from '../../api/org'
import { Plus, Pencil, UserX, UserCheck, Archive, ArchiveRestore } from 'lucide-react'
import type { User, UserRole, OrgHierarchy } from '../../types'
import { ROLE_LABELS, ROLE_SCOPE_TYPE } from '../../types'

const ALL_ROLES: UserRole[] = ['admin', 'vp', 'director', 'superintendent', 'manager', 'supervisor', 'operator']

const ROLE_COLORS: Record<string, string> = {
  admin: 'bg-red-100 text-red-700',
  vp: 'bg-purple-100 text-purple-700',
  director: 'bg-indigo-100 text-indigo-700',
  superintendent: 'bg-blue-100 text-blue-700',
  manager: 'bg-cyan-100 text-cyan-700',
  supervisor: 'bg-green-100 text-green-700',
  operator: 'bg-gray-100 text-gray-700',
}

// Scope types that need a region filter (below region level)
const NEEDS_REGION_FILTER = new Set(['facility', 'department', 'cell'])

interface FormState {
  username: string
  password: string
  first_name: string
  last_name: string
  role: UserRole
  region_id: string
  scope_id: string
}

const emptyForm: FormState = {
  username: '', password: '', first_name: '', last_name: '', role: 'operator', region_id: '', scope_id: '',
}

function getRegionOptions(hierarchy: OrgHierarchy[] | undefined) {
  if (!hierarchy) return []
  const options: { id: string; label: string }[] = []
  for (const org of hierarchy) {
    for (const region of org.regions) {
      options.push({ id: region.id, label: `${org.name} > ${region.name}` })
    }
  }
  return options
}

function getScopeOptions(role: UserRole, hierarchy: OrgHierarchy[] | undefined, regionId?: string) {
  if (!hierarchy || hierarchy.length === 0) return []
  const scopeType = ROLE_SCOPE_TYPE[role]
  if (!scopeType) return []

  const options: { id: string; label: string }[] = []
  for (const org of hierarchy) {
    if (scopeType === 'organization') {
      options.push({ id: org.id, label: org.name })
    }
    for (const region of org.regions) {
      // Skip regions that don't match the filter
      if (regionId && NEEDS_REGION_FILTER.has(scopeType) && region.id !== regionId) continue

      if (scopeType === 'region') {
        options.push({ id: region.id, label: `${org.name} > ${region.name}` })
      }
      for (const facility of region.facilities) {
        if (scopeType === 'facility') {
          options.push({ id: facility.id, label: `${region.name} > ${facility.name}` })
        }
        for (const dept of facility.departments) {
          if (scopeType === 'department') {
            options.push({ id: dept.id, label: `${facility.name} > ${dept.name}` })
          }
          for (const cell of dept.cells) {
            if (scopeType === 'cell') {
              options.push({ id: cell.id, label: `${dept.name} > ${cell.name}` })
            }
          }
        }
      }
    }
  }
  return options
}

function findRegionForScope(scopeType: string | null, scopeId: string, hierarchy: OrgHierarchy[] | undefined): string {
  if (!hierarchy || !scopeType || !scopeId || !NEEDS_REGION_FILTER.has(scopeType)) return ''
  for (const org of hierarchy) {
    for (const region of org.regions) {
      if (scopeType === 'facility') {
        if (region.facilities.some(f => f.id === scopeId)) return region.id
      }
      for (const facility of region.facilities) {
        if (scopeType === 'department') {
          if (facility.departments.some(d => d.id === scopeId)) return region.id
        }
        for (const dept of facility.departments) {
          if (scopeType === 'cell') {
            if (dept.cells.some(c => c.id === scopeId)) return region.id
          }
        }
      }
    }
  }
  return ''
}

export default function UserManagement() {
  const qc = useQueryClient()
  const [showArchived, setShowArchived] = useState(false)
  const { data: users, isLoading } = useQuery({
    queryKey: ['users', showArchived],
    queryFn: () => getUsers(0, 200, showArchived),
  })
  const { data: hierarchy } = useQuery({ queryKey: ['hierarchy'], queryFn: getHierarchy })
  const [showCreate, setShowCreate] = useState(false)
  const [editUser, setEditUser] = useState<User | null>(null)
  const [confirmArchive, setConfirmArchive] = useState<User | null>(null)
  const [form, setForm] = useState<FormState>({ ...emptyForm })
  const [editForm, setEditForm] = useState<{ first_name: string; last_name: string; role: UserRole; region_id: string; scope_id: string; password: string }>({
    first_name: '', last_name: '', role: 'operator', region_id: '', scope_id: '', password: '',
  })

  const createMutation = useMutation({
    mutationFn: () => {
      const scopeType = ROLE_SCOPE_TYPE[form.role]
      return createUser({
        username: form.username,
        password: form.password,
        first_name: form.first_name,
        last_name: form.last_name,
        role: form.role,
        scope_type: scopeType,
        scope_id: scopeType ? form.scope_id || null : null,
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] })
      setShowCreate(false)
      setForm({ ...emptyForm })
    },
  })

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editUser) return Promise.reject()
      const scopeType = ROLE_SCOPE_TYPE[editForm.role]
      const data: Record<string, unknown> = {
        first_name: editForm.first_name,
        last_name: editForm.last_name,
        role: editForm.role,
        scope_type: scopeType,
        scope_id: scopeType ? editForm.scope_id || null : null,
      }
      if (editForm.password) data.password = editForm.password
      return updateUser(editUser.id, data as Partial<User> & { password?: string })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] })
      setEditUser(null)
    },
  })

  const toggleActiveMutation = useMutation({
    mutationFn: (user: User) => updateUser(user.id, { is_active: !user.is_active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  })

  const archiveMutation = useMutation({
    mutationFn: (user: User) => archiveUser(user.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] })
      setConfirmArchive(null)
    },
  })

  const restoreMutation = useMutation({
    mutationFn: (user: User) => restoreUser(user.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  })

  const openEdit = (u: User) => {
    const scopeType = ROLE_SCOPE_TYPE[u.role]
    setEditUser(u)
    setEditForm({
      first_name: u.first_name,
      last_name: u.last_name,
      role: u.role,
      region_id: findRegionForScope(scopeType, u.scope_id || '', hierarchy),
      scope_id: u.scope_id || '',
      password: '',
    })
  }

  const roleBadge = (role: string) => (
    <span className={`px-2 py-0.5 rounded text-xs font-medium ${ROLE_COLORS[role] || 'bg-gray-100'}`}>
      {ROLE_LABELS[role as UserRole] || role}
    </span>
  )

  const scopeType = ROLE_SCOPE_TYPE[form.role]
  const needsRegion = scopeType ? NEEDS_REGION_FILTER.has(scopeType) : false
  const regionOptions = getRegionOptions(hierarchy)
  const scopeOptions = getScopeOptions(form.role, hierarchy, needsRegion ? form.region_id : undefined)

  const editScopeType = ROLE_SCOPE_TYPE[editForm.role]
  const editNeedsRegion = editScopeType ? NEEDS_REGION_FILTER.has(editScopeType) : false
  const editScopeOptions = getScopeOptions(editForm.role, hierarchy, editNeedsRegion ? editForm.region_id : undefined)

  const inputCls = "w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none"

  if (isLoading) return <div className="text-sm text-gray-500">Loading...</div>

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-900">User Management</h1>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-gray-300 text-sst-500 focus:ring-sst-500"
            />
            Show Archived
          </label>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 bg-sst-500 text-white px-3 py-2 rounded-md text-sm font-medium hover:bg-sst-600"
          >
            <Plus className="w-4 h-4" /> Add User
          </button>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left">
            <tr>
              <th className="px-4 py-3 font-medium text-gray-500">Name</th>
              <th className="px-4 py-3 font-medium text-gray-500">Username</th>
              <th className="px-4 py-3 font-medium text-gray-500">Role</th>
              <th className="px-4 py-3 font-medium text-gray-500">Scope</th>
              <th className="px-4 py-3 font-medium text-gray-500">Status</th>
              <th className="px-4 py-3 font-medium text-gray-500 w-28">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {users?.map((u: User) => {
              const isArchived = !!u.archived_at
              return (
                <tr key={u.id} className={`hover:bg-gray-50 ${isArchived ? 'opacity-50' : ''}`}>
                  <td className="px-4 py-3 font-medium text-gray-900">{u.first_name} {u.last_name}</td>
                  <td className="px-4 py-3 text-gray-600">{u.username}</td>
                  <td className="px-4 py-3">{roleBadge(u.role)}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs">
                    {u.scope_name || (u.scope_type ? `${u.scope_type}` : '—')}
                  </td>
                  <td className="px-4 py-3">
                    {isArchived ? (
                      <span className="text-xs text-amber-600 font-medium">Archived</span>
                    ) : (
                      <span className={`text-xs ${u.is_active ? 'text-green-600' : 'text-red-600'}`}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      {isArchived ? (
                        <button
                          onClick={() => restoreMutation.mutate(u)}
                          className="p-1 text-gray-400 hover:text-green-600"
                          title="Restore"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <>
                          <button onClick={() => openEdit(u)} className="p-1 text-gray-400 hover:text-sst-500" title="Edit">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => toggleActiveMutation.mutate(u)}
                            className={`p-1 ${u.is_active ? 'text-gray-400 hover:text-red-600' : 'text-gray-400 hover:text-green-600'}`}
                            title={u.is_active ? 'Deactivate' : 'Activate'}
                          >
                            {u.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            onClick={() => setConfirmArchive(u)}
                            className="p-1 text-gray-400 hover:text-amber-600"
                            title="Archive"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Confirm Archive Modal */}
      {confirmArchive && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-sm p-5">
            <h3 className="font-medium text-gray-900 mb-2">Archive User</h3>
            <p className="text-sm text-gray-600 mb-4">
              Are you sure you want to archive <strong>{confirmArchive.first_name} {confirmArchive.last_name}</strong>?
              They will be deactivated and hidden from the default user list.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmArchive(null)} className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
              <button
                onClick={() => archiveMutation.mutate(confirmArchive)}
                disabled={archiveMutation.isPending}
                className="px-3 py-1.5 text-sm bg-amber-500 text-white rounded-md hover:bg-amber-600 disabled:opacity-50"
              >
                {archiveMutation.isPending ? 'Archiving...' : 'Archive User'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-5">
            <h3 className="font-medium text-gray-900 mb-4">Create User</h3>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input placeholder="First name" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none" />
                <input placeholder="Last name" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none" />
              </div>
              <input placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className={inputCls} />
              <input placeholder="Password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={inputCls} />
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as UserRole, region_id: '', scope_id: '' })}
                className={inputCls}
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
              {needsRegion && (
                <select
                  value={form.region_id}
                  onChange={(e) => setForm({ ...form, region_id: e.target.value, scope_id: '' })}
                  className={inputCls}
                >
                  <option value="">Select region...</option>
                  {regionOptions.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              )}
              {scopeType && (!needsRegion || form.region_id) && (
                <select
                  value={form.scope_id}
                  onChange={(e) => setForm({ ...form, scope_id: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Select {scopeType}...</option>
                  {scopeOptions.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              )}
            </div>
            {createMutation.isError && (
              <p className="mt-2 text-xs text-red-600">Failed to create user. Check inputs.</p>
            )}
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => { setShowCreate(false); setForm({ ...emptyForm }) }} className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
              <button
                onClick={() => createMutation.mutate()}
                disabled={createMutation.isPending || !form.username || !form.password || (!!scopeType && !form.scope_id)}
                className="px-3 py-1.5 text-sm bg-sst-500 text-white rounded-md hover:bg-sst-600 disabled:opacity-50"
              >
                {createMutation.isPending ? 'Creating...' : 'Create User'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editUser && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-5">
            <h3 className="font-medium text-gray-900 mb-4">Edit User: {editUser.username}</h3>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input placeholder="First name" value={editForm.first_name} onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })} className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none" />
                <input placeholder="Last name" value={editForm.last_name} onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })} className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none" />
              </div>
              <input placeholder="New password (leave blank to keep)" type="password" value={editForm.password} onChange={(e) => setEditForm({ ...editForm, password: e.target.value })} className={inputCls} />
              <select
                value={editForm.role}
                onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole, region_id: '', scope_id: '' })}
                className={inputCls}
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
              {editNeedsRegion && (
                <select
                  value={editForm.region_id}
                  onChange={(e) => setEditForm({ ...editForm, region_id: e.target.value, scope_id: '' })}
                  className={inputCls}
                >
                  <option value="">Select region...</option>
                  {regionOptions.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              )}
              {editScopeType && (!editNeedsRegion || editForm.region_id) && (
                <select
                  value={editForm.scope_id}
                  onChange={(e) => setEditForm({ ...editForm, scope_id: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Select {editScopeType}...</option>
                  {editScopeOptions.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              )}
            </div>
            {updateMutation.isError && (
              <p className="mt-2 text-xs text-red-600">Failed to update user.</p>
            )}
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setEditUser(null)} className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
              <button
                onClick={() => updateMutation.mutate()}
                disabled={updateMutation.isPending || (!!editScopeType && !editForm.scope_id)}
                className="px-3 py-1.5 text-sm bg-sst-500 text-white rounded-md hover:bg-sst-600 disabled:opacity-50"
              >
                {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
