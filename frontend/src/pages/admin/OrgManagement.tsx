import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  getHierarchy, createOrganization, createRegion, createFacility, createDepartment, createCell,
  updateOrganization, updateRegion, updateFacility, updateDepartment, updateCell,
  deleteOrganization, deleteRegion, deleteFacility, deleteDepartment, deleteCell,
} from '../../api/org'
import { Plus, Pencil, Trash2, Building2, MapPin, Factory, Layers, Grid3X3 } from 'lucide-react'
import type { OrgHierarchy } from '../../types'

type ModalState = {
  mode: 'create' | 'edit'
  type: string
  parentId?: string
  entityId?: string
} | null

export default function OrgManagement() {
  const qc = useQueryClient()
  const { data: hierarchy, isLoading } = useQuery({ queryKey: ['hierarchy'], queryFn: getHierarchy })

  const [modal, setModal] = useState<ModalState>(null)
  const [name, setName] = useState('')

  const invalidate = () => qc.invalidateQueries({ queryKey: ['hierarchy'] })

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!modal) return
      if (modal.mode === 'create') {
        switch (modal.type) {
          case 'organization': return createOrganization(name)
          case 'region': return createRegion(name, modal.parentId!)
          case 'facility': return createFacility(name, modal.parentId!)
          case 'department': return createDepartment(name, modal.parentId!)
          case 'cell': return createCell(name, modal.parentId!)
        }
      } else {
        const id = modal.entityId!
        switch (modal.type) {
          case 'organization': return updateOrganization(id, { name })
          case 'region': return updateRegion(id, { name })
          case 'facility': return updateFacility(id, { name })
          case 'department': return updateDepartment(id, { name })
          case 'cell': return updateCell(id, { name })
        }
      }
    },
    onSuccess: () => {
      invalidate()
      setModal(null)
      setName('')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async ({ type, id }: { type: string; id: string }) => {
      switch (type) {
        case 'organization': return deleteOrganization(id)
        case 'region': return deleteRegion(id)
        case 'facility': return deleteFacility(id)
        case 'department': return deleteDepartment(id)
        case 'cell': return deleteCell(id)
      }
    },
    onSuccess: invalidate,
  })

  const openCreate = (type: string, parentId?: string) => {
    setModal({ mode: 'create', type, parentId })
    setName('')
  }

  const openEdit = (type: string, entityId: string, currentName: string) => {
    setModal({ mode: 'edit', type, entityId })
    setName(currentName)
  }

  const handleDelete = (type: string, id: string, entityName: string) => {
    if (confirm(`Delete ${type} "${entityName}" and all its children? This cannot be undone.`)) {
      deleteMutation.mutate({ type, id })
    }
  }

  const actionBtns = (type: string, id: string, entityName: string, addChild?: { type: string; label: string }) => (
    <div className="flex items-center gap-1">
      {addChild && (
        <button onClick={() => openCreate(addChild.type, id)} className="text-xs text-sst-500 hover:underline flex items-center gap-0.5 mr-1">
          <Plus className="w-3 h-3" /> {addChild.label}
        </button>
      )}
      <button onClick={() => openEdit(type, id, entityName)} className="p-0.5 text-gray-300 hover:text-sst-500" title="Rename">
        <Pencil className="w-3 h-3" />
      </button>
      <button onClick={() => handleDelete(type, id, entityName)} className="p-0.5 text-gray-300 hover:text-red-500" title="Delete">
        <Trash2 className="w-3 h-3" />
      </button>
    </div>
  )

  if (isLoading) return <div className="text-sm text-gray-500">Loading...</div>

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-900">Organization Structure</h1>
        <button
          onClick={() => openCreate('organization')}
          className="flex items-center gap-1.5 bg-sst-500 text-white px-3 py-2 rounded-md text-sm font-medium hover:bg-sst-600"
        >
          <Plus className="w-4 h-4" /> Add Organization
        </button>
      </div>

      {deleteMutation.isError && (
        <div className="mb-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
          {(deleteMutation.error as any)?.response?.data?.detail || 'Failed to delete. It may have users assigned to it.'}
        </div>
      )}

      <div className="space-y-3">
        {hierarchy?.map((org) => (
          <div key={org.id} className="bg-white border border-gray-200 rounded-lg">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-gray-400" />
                <span className="font-medium text-sm">{org.name}</span>
              </div>
              {actionBtns('organization', org.id, org.name, { type: 'region', label: 'Region' })}
            </div>

            {org.regions.map((region) => (
              <div key={region.id} className="ml-4 border-l border-gray-100">
                <div className="flex items-center justify-between px-4 py-2">
                  <div className="flex items-center gap-2 text-sm">
                    <MapPin className="w-3.5 h-3.5 text-gray-400" />
                    {region.name}
                  </div>
                  {actionBtns('region', region.id, region.name, { type: 'facility', label: 'Facility' })}
                </div>

                {region.facilities.map((fac) => (
                  <div key={fac.id} className="ml-4 border-l border-gray-100">
                    <div className="flex items-center justify-between px-4 py-2">
                      <div className="flex items-center gap-2 text-sm">
                        <Factory className="w-3.5 h-3.5 text-gray-400" />
                        {fac.name}
                      </div>
                      {actionBtns('facility', fac.id, fac.name, { type: 'department', label: 'Dept' })}
                    </div>

                    {fac.departments.map((dept) => (
                      <div key={dept.id} className="ml-4 border-l border-gray-100">
                        <div className="flex items-center justify-between px-4 py-2">
                          <div className="flex items-center gap-2 text-sm">
                            <Layers className="w-3.5 h-3.5 text-gray-400" />
                            {dept.name}
                          </div>
                          {actionBtns('department', dept.id, dept.name, { type: 'cell', label: 'Cell' })}
                        </div>

                        {dept.cells.map((cell) => (
                          <div key={cell.id} className="ml-4 px-4 py-1.5 text-sm text-gray-600 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Grid3X3 className="w-3 h-3 text-gray-300" />
                              {cell.name}
                            </div>
                            <div className="flex items-center gap-1">
                              <button onClick={() => openEdit('cell', cell.id, cell.name)} className="p-0.5 text-gray-300 hover:text-sst-500" title="Rename">
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button onClick={() => handleDelete('cell', cell.id, cell.name)} className="p-0.5 text-gray-300 hover:text-red-500" title="Delete">
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* Create / Edit Modal */}
      {modal && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-sm p-5">
            <h3 className="font-medium text-gray-900 mb-3 capitalize">
              {modal.mode === 'create' ? `Add ${modal.type}` : `Rename ${modal.type}`}
            </h3>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm mb-3 focus:ring-2 focus:ring-sst-500 outline-none"
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) saveMutation.mutate() }}
            />
            {saveMutation.isError && (
              <p className="mb-2 text-xs text-red-600">Failed to save. Check permissions.</p>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => { setModal(null); setName('') }} className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
              <button
                onClick={() => saveMutation.mutate()}
                disabled={!name.trim() || saveMutation.isPending}
                className="px-3 py-1.5 text-sm bg-sst-500 text-white rounded-md hover:bg-sst-600 disabled:opacity-50"
              >
                {saveMutation.isPending ? 'Saving...' : modal.mode === 'create' ? 'Create' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
