import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getMetricTargets, createMetricTarget, deleteMetricTarget } from '../../api/metrics'
import { getHierarchy } from '../../api/org'
import type { MetricTarget } from '../../api/metrics'
import { Plus, Trash2 } from 'lucide-react'

const SCOPE_LEVELS = ['organization', 'region', 'facility', 'department', 'cell'] as const
const SCOPE_LABELS: Record<string, string> = {
  organization: 'Organization',
  region: 'Region',
  facility: 'Facility',
  department: 'Department',
  cell: 'Cell',
}

interface Props {
  metricId: string
  metricName: string
}

export default function TargetEditor({ metricId, metricName }: Props) {
  const qc = useQueryClient()
  const { data: targets, isLoading } = useQuery({
    queryKey: ['metric-targets', metricId],
    queryFn: () => getMetricTargets(metricId),
  })
  const { data: hierarchy } = useQuery({
    queryKey: ['hierarchy'],
    queryFn: getHierarchy,
  })

  const [adding, setAdding] = useState(false)
  const [newScope, setNewScope] = useState<{ type: string; id: string }>({ type: '', id: '' })
  const [newValue, setNewValue] = useState('')

  const createMut = useMutation({
    mutationFn: () => createMetricTarget({
      metric_id: metricId,
      scope_type: newScope.type,
      scope_id: newScope.id,
      target_value: parseFloat(newValue),
      effective_from: new Date().toISOString().split('T')[0],
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['metric-targets', metricId] })
      setAdding(false)
      setNewScope({ type: '', id: '' })
      setNewValue('')
    },
  })

  const deleteMut = useMutation({
    mutationFn: (targetId: string) => deleteMetricTarget(targetId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['metric-targets', metricId] }),
  })

  // Build scope options from hierarchy
  const scopeOptions: { type: string; id: string; name: string }[] = []
  if (hierarchy) {
    for (const org of hierarchy) {
      scopeOptions.push({ type: 'organization', id: org.id, name: org.name })
      for (const region of org.regions) {
        scopeOptions.push({ type: 'region', id: region.id, name: region.name })
        for (const facility of region.facilities) {
          scopeOptions.push({ type: 'facility', id: facility.id, name: facility.name })
          for (const dept of facility.departments) {
            scopeOptions.push({ type: 'department', id: dept.id, name: dept.name })
            for (const cell of dept.cells) {
              scopeOptions.push({ type: 'cell', id: cell.id, name: cell.name })
            }
          }
        }
      }
    }
  }

  const filteredOptions = newScope.type
    ? scopeOptions.filter((o) => o.type === newScope.type)
    : []

  // Resolve scope name for existing targets
  const getScopeName = (scopeType: string, scopeId: string) => {
    const match = scopeOptions.find((o) => o.type === scopeType && o.id === scopeId)
    return match ? match.name : scopeId.slice(0, 8)
  }

  // Group targets by scope level
  const groupedTargets: Record<string, MetricTarget[]> = {}
  for (const t of targets || []) {
    if (!groupedTargets[t.scope_type]) groupedTargets[t.scope_type] = []
    groupedTargets[t.scope_type].push(t)
  }

  if (isLoading) return <div className="text-xs text-gray-400 py-2">Loading targets...</div>

  return (
    <div className="bg-gray-50 px-4 py-3 border-t border-gray-100">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-gray-500">Targets for {metricName}</span>
        <button
          onClick={() => setAdding(true)}
          className="flex items-center gap-1 text-[11px] text-sst-500 hover:text-sst-600"
        >
          <Plus className="w-3 h-3" /> Add Target
        </button>
      </div>

      {/* Existing targets grouped by scope level */}
      {SCOPE_LEVELS.map((level) => {
        const levelTargets = groupedTargets[level]
        if (!levelTargets || levelTargets.length === 0) return null
        return (
          <div key={level} className="mb-2">
            <div className="text-[10px] font-medium text-gray-400 uppercase tracking-wider mb-1">
              {SCOPE_LABELS[level]}
            </div>
            {levelTargets.map((t) => (
              <div key={t.id} className="flex items-center gap-2 py-1">
                <span className="text-xs text-gray-700 w-36 truncate">{getScopeName(t.scope_type, t.scope_id)}</span>
                <span className="text-xs font-medium text-gray-900 w-20">{t.target_value}</span>
                <span className="text-[10px] text-gray-400">from {t.effective_from}</span>
                <button
                  onClick={() => deleteMut.mutate(t.id)}
                  className="ml-auto p-0.5 text-gray-300 hover:text-red-500"
                  title="Delete target"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )
      })}

      {(!targets || targets.length === 0) && !adding && (
        <div className="text-xs text-gray-400 py-1">No targets set.</div>
      )}

      {/* Add target form */}
      {adding && (
        <div className="flex items-end gap-2 mt-2 pt-2 border-t border-gray-200">
          <div className="flex-1">
            <label className="text-[10px] text-gray-500 block mb-0.5">Scope Level</label>
            <select
              value={newScope.type}
              onChange={(e) => setNewScope({ type: e.target.value, id: '' })}
              className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs"
            >
              <option value="">Select level...</option>
              {SCOPE_LEVELS.map((l) => (
                <option key={l} value={l}>{SCOPE_LABELS[l]}</option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <label className="text-[10px] text-gray-500 block mb-0.5">Entity</label>
            <select
              value={newScope.id}
              onChange={(e) => setNewScope({ ...newScope, id: e.target.value })}
              className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs"
              disabled={!newScope.type}
            >
              <option value="">Select...</option>
              {filteredOptions.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </div>
          <div className="w-24">
            <label className="text-[10px] text-gray-500 block mb-0.5">Target Value</label>
            <input
              type="number"
              step="any"
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs"
              placeholder="e.g. 95"
            />
          </div>
          <button
            onClick={() => createMut.mutate()}
            disabled={!newScope.id || !newValue || createMut.isPending}
            className="px-2.5 py-1.5 text-xs bg-sst-500 text-white rounded disabled:opacity-50"
          >
            {createMut.isPending ? '...' : 'Add'}
          </button>
          <button
            onClick={() => { setAdding(false); setNewScope({ type: '', id: '' }); setNewValue('') }}
            className="px-2 py-1.5 text-xs text-gray-400 hover:text-gray-600"
          >
            Cancel
          </button>
        </div>
      )}
      {createMut.isError && (
        <p className="text-[10px] text-red-600 mt-1">Failed to create target.</p>
      )}
    </div>
  )
}
