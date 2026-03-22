import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil } from 'lucide-react'
import { getScopeBreakdown, createKPIEntry } from '../../api/kpi'
import { usePermissions } from '../../hooks/usePermissions'
import type { KPIBoardCategory, BoardMetricInfo } from '../../types'

const STATUS_COLORS: Record<string, string> = { green: '#22c55e', red: '#ef4444' }

interface Props {
  category: KPIBoardCategory
  day: number
  year: number
  month: number
  scopeType: string
  scopeId: string
  onClose: () => void
}

export default function ScopeDetailPanel({ category, day, year, month, scopeType, scopeId, onClose }: Props) {
  const { canEnterData } = usePermissions()
  const qc = useQueryClient()

  const hasMultipleMetrics = category.metrics && category.metrics.length > 1
  const [metricIdx, setMetricIdx] = useState(() => {
    if (!category.metrics || category.metrics.length <= 1) return 0
    const idx = category.metrics.findIndex((m) => m.is_primary)
    return idx >= 0 ? idx : 0
  })

  const activeMetric: BoardMetricInfo | null = category.metrics?.[metricIdx] ?? null
  const metricId = activeMetric?.metric_id ?? category.metric_id
  const dateISO = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const dateStr = new Date(year, month - 1, day).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })

  const { data: breakdown, isLoading } = useQuery({
    queryKey: ['scope-breakdown', scopeType, scopeId, dateISO, metricId],
    queryFn: () => getScopeBreakdown(scopeType, scopeId, dateISO, metricId!),
    enabled: !!metricId,
  })

  // Inline edit state
  const [editingCellId, setEditingCellId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [editWeight, setEditWeight] = useState('')

  const saveMutation = useMutation({
    mutationFn: (cellId: string) => {
      const payload: Parameters<typeof createKPIEntry>[0] = {
        cell_id: cellId,
        date: dateISO,
        actual_value: parseFloat(editValue),
      }
      if (metricId) payload.metric_id = metricId
      else payload.category_id = category.id
      if (editWeight.trim()) payload.weight_value = parseFloat(editWeight)
      return createKPIEntry(payload)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['scope-board'] })
      qc.invalidateQueries({ queryKey: ['scope-breakdown'] })
      qc.invalidateQueries({ queryKey: ['board'] })
      qc.invalidateQueries({ queryKey: ['board-actions'] })
      setEditingCellId(null)
    },
  })

  const startEdit = (cellId: string, currentValue: number | null, currentWeight: number | null) => {
    setEditingCellId(cellId)
    setEditValue(currentValue != null ? String(currentValue) : '')
    setEditWeight(currentWeight != null ? String(currentWeight) : '')
  }

  const cancelEdit = () => {
    setEditingCellId(null)
    setEditValue('')
    setEditWeight('')
  }

  // Find the rolled-up entry for this day
  const metricEntries = activeMetric?.entries ?? category.entries
  const dayEntry = metricEntries.find((e) => new Date(e.date).getDate() === day)

  return (
    <div className="border-2 rounded-xl p-4 relative mb-5" style={{ borderColor: category.color }}>
      <button onClick={onClose} className="absolute top-2 right-3 text-lg text-gray-400 hover:text-gray-600">&times;</button>

      <div className="flex items-center gap-2.5 mb-3.5">
        <div
          className="w-[30px] h-[30px] rounded-full text-white flex items-center justify-center text-[13px] font-semibold"
          style={{ backgroundColor: category.color }}
        >
          {category.key}
        </div>
        <div>
          <div className="text-sm font-medium text-gray-900 dark:text-gray-100">{category.label} — Day {day}</div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400">{dateStr}</div>
        </div>
      </div>

      {/* Metric tabs */}
      {hasMultipleMetrics && (
        <div className="flex gap-1 mb-3">
          {category.metrics!.map((m, i) => (
            <button
              key={m.metric_id}
              onClick={() => { setMetricIdx(i); cancelEdit() }}
              className={`px-2.5 py-1 text-[10px] rounded-full transition-colors ${
                i === metricIdx
                  ? 'text-white font-medium'
                  : 'text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600'
              }`}
              style={i === metricIdx ? { backgroundColor: category.color } : {}}
              title={m.metric_name}
            >
              {m.short_code}
            </button>
          ))}
        </div>
      )}

      {/* Rolled-up value */}
      {dayEntry && (
        <div className="flex items-center gap-3 mb-3 p-2.5 rounded-lg bg-gray-50 dark:bg-slate-800/50">
          <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            Rolled-up: {dayEntry.actual}{activeMetric?.unit === '%' ? '%' : ` ${activeMetric?.unit || ''}`}
          </div>
          <div
            className="w-2.5 h-2.5 rounded-full"
            style={{ backgroundColor: STATUS_COLORS[dayEntry.status] || '#9ca3af' }}
          />
          <span className="text-xs text-gray-500">
            Target: {(activeMetric?.target ?? category.target).value}
          </span>
        </div>
      )}

      {/* Breakdown table */}
      {isLoading && <div className="text-xs text-gray-400 py-3">Loading breakdown...</div>}

      {breakdown && breakdown.children.length > 0 && (
        <div className="border border-gray-200 dark:border-gray-700/50 rounded-lg overflow-hidden">
          <div className="grid grid-cols-[1fr_80px_80px_60px_28px] gap-2 px-3 py-1.5 bg-gray-50 dark:bg-slate-800 text-[10px] font-medium text-gray-400 uppercase">
            <div>Cell</div>
            <div className="text-right">Value</div>
            <div className="text-right">Weight</div>
            <div className="text-center">Status</div>
            <div />
          </div>
          {breakdown.children.map((child) => {
            const isEditing = editingCellId === child.scope_id
            const isCell = child.scope_type === 'cell'

            if (isEditing) {
              return (
                <div
                  key={child.scope_id}
                  className="px-3 py-2 border-t border-gray-100 dark:border-gray-700/30 bg-gray-50/50 dark:bg-slate-800/30"
                >
                  <div className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">{child.name}</div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="text-[10px] text-gray-400 mb-0.5 block">Value</label>
                      <input
                        type="number"
                        step="any"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        className="w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-xs focus:ring-2 focus:ring-sst-500 outline-none bg-white dark:bg-slate-700 text-gray-900 dark:text-gray-100"
                        autoFocus
                      />
                    </div>
                    <div className="flex-1">
                      <label className="text-[10px] text-gray-400 mb-0.5 block">Weight</label>
                      <input
                        type="number"
                        step="any"
                        value={editWeight}
                        onChange={(e) => setEditWeight(e.target.value)}
                        className="w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-xs focus:ring-2 focus:ring-sst-500 outline-none bg-white dark:bg-slate-700 text-gray-900 dark:text-gray-100"
                      />
                    </div>
                    <button
                      onClick={() => saveMutation.mutate(child.scope_id)}
                      disabled={saveMutation.isPending || !editValue}
                      className="px-2.5 py-1.5 text-[11px] text-white rounded disabled:opacity-50"
                      style={{ backgroundColor: category.color }}
                    >
                      {saveMutation.isPending ? '...' : 'Save'}
                    </button>
                    <button
                      onClick={cancelEdit}
                      className="px-2 py-1.5 text-[11px] text-gray-500 hover:text-gray-700"
                    >
                      Cancel
                    </button>
                  </div>
                  {saveMutation.isError && (
                    <p className="mt-1 text-[10px] text-red-500">
                      {(saveMutation.error as any)?.response?.data?.detail || 'Failed to save entry.'}
                    </p>
                  )}
                </div>
              )
            }

            return (
              <div
                key={child.scope_id}
                className="grid grid-cols-[1fr_80px_80px_60px_28px] gap-2 px-3 py-2 border-t border-gray-100 dark:border-gray-700/30 items-center"
              >
                <div className="text-xs font-medium text-gray-700 dark:text-gray-300">{child.name}</div>
                <div className="text-xs text-right text-gray-900 dark:text-gray-100">
                  {child.actual_value != null ? child.actual_value : '—'}
                </div>
                <div className="text-xs text-right text-gray-500">
                  {child.weight_value != null ? child.weight_value.toLocaleString() : '—'}
                </div>
                <div className="flex justify-center">
                  {child.status ? (
                    <div
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: STATUS_COLORS[child.status] || '#9ca3af' }}
                    />
                  ) : (
                    <span className="text-[10px] text-gray-300">—</span>
                  )}
                </div>
                <div className="flex justify-center">
                  {canEnterData && isCell && (
                    <button
                      onClick={() => startEdit(child.scope_id, child.actual_value, child.weight_value)}
                      className="p-0.5 text-gray-300 hover:text-sst-500 transition-colors"
                      title={`Edit ${child.name}`}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {breakdown && breakdown.children.length === 0 && (
        <div className="text-xs text-gray-400 py-2">No child data for this date.</div>
      )}
    </div>
  )
}
