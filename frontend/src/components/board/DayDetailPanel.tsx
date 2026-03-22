import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil } from 'lucide-react'
import { createKPIEntry } from '../../api/kpi'
import { usePermissions } from '../../hooks/usePermissions'
import type { KPIBoardCategory, BoardMetricInfo } from '../../types'
import MetricCard from '../shared/MetricCard'

const STATUS_COLORS = { green: '#22c55e', red: '#ef4444' }
const STATUS_LABELS = { green: 'On target', red: 'Miss' }

interface Props {
  category: KPIBoardCategory
  day: number
  year: number
  month: number
  cellId?: string
  onClose: () => void
}

export default function DayDetailPanel({ category, day, year, month, cellId, onClose }: Props) {
  const { canEnterData } = usePermissions()
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [weightValue, setWeightValue] = useState('')
  const [notes, setNotes] = useState('')

  const hasMultipleMetrics = category.metrics && category.metrics.length > 1
  const [metricIdx, setMetricIdx] = useState(() => {
    if (!category.metrics || category.metrics.length <= 1) return 0
    const idx = category.metrics.findIndex((m) => m.is_primary)
    return idx >= 0 ? idx : 0
  })

  // Active metric info (or fallback to category-level)
  const activeMetric: BoardMetricInfo | null = category.metrics?.[metricIdx] ?? null
  const metricEntries = activeMetric?.entries ?? category.entries
  const metricTarget = activeMetric?.target ?? category.target
  const metricId = activeMetric?.metric_id ?? category.metric_id
  const wLabel = activeMetric?.weight_label ?? category.weight_label
  const wUnit = activeMetric?.weight_unit ?? category.weight_unit
  const metricUnit = activeMetric?.unit ?? (category.key === 'S' ? 'count' : '%')

  const dateObj = new Date(year, month - 1, day)
  const dateStr = dateObj.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
  const dateISO = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`

  const entry = metricEntries.find((e) => new Date(e.date).getDate() === day)

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!cellId) return Promise.reject('No cell ID')
      const payload: Parameters<typeof createKPIEntry>[0] = {
        cell_id: cellId,
        date: dateISO,
        actual_value: parseFloat(value),
        notes: notes || undefined,
      }
      if (metricId) {
        payload.metric_id = metricId
      } else {
        payload.category_id = category.id
      }
      if (wLabel && weightValue.trim()) {
        payload.weight_value = parseFloat(weightValue)
      }
      return createKPIEntry(payload)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['board'] })
      qc.invalidateQueries({ queryKey: ['board-actions'] })
      qc.invalidateQueries({ queryKey: ['scope-board'] })
      setEditing(false)
    },
  })

  const startEdit = () => {
    setValue(entry ? String(entry.actual) : '')
    setWeightValue(entry?.weight_value ? String(entry.weight_value) : '')
    setNotes(entry?.notes || '')
    setEditing(true)
  }

  const unit = metricUnit === 'count' ? '' : metricUnit === '%' ? '%' : ` ${metricUnit}`
  const targetDisplay = metricTarget.value === 0 && category.key === 'S' ? '0 incidents' : `${metricTarget.value}${unit}`

  // Metric tabs header
  const metricTabs = hasMultipleMetrics ? (
    <div className="flex gap-1 mb-3">
      {category.metrics!.map((m, i) => (
        <button
          key={m.metric_id}
          onClick={() => { setMetricIdx(i); setEditing(false) }}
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
  ) : null

  // No entry and not editing — offer to create
  if (!entry && !editing) {
    if (!cellId || !canEnterData) return null
    return (
      <div className="border-2 rounded-xl p-4 relative mb-5" style={{ borderColor: category.color }}>
        <button onClick={onClose} className="absolute top-2 right-3 text-lg text-gray-400 hover:text-gray-600">&times;</button>
        <div className="flex items-center gap-2.5 mb-3.5">
          <div className="w-[30px] h-[30px] rounded-full text-white flex items-center justify-center text-[13px] font-semibold" style={{ backgroundColor: category.color }}>
            {category.key}
          </div>
          <div>
            <div className="text-sm font-medium text-gray-900 dark:text-gray-100">{category.label} — Day {day}</div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400">{dateStr}</div>
          </div>
        </div>
        {metricTabs}
        <div className="text-sm text-gray-500 mb-3">No entry for this day{activeMetric ? ` (${activeMetric.metric_name})` : ''}.</div>
        <button
          onClick={startEdit}
          className="px-3 py-1.5 text-xs font-medium rounded-lg text-white"
          style={{ backgroundColor: category.color }}
        >
          Enter Value
        </button>
      </div>
    )
  }

  // Edit form
  if (editing) {
    return (
      <div className="border-2 rounded-xl p-4 relative mb-5" style={{ borderColor: category.color }}>
        <button onClick={() => { setEditing(false); if (!entry) onClose() }} className="absolute top-2 right-3 text-lg text-gray-400 hover:text-gray-600">&times;</button>
        <div className="flex items-center gap-2.5 mb-3.5">
          <div className="w-[30px] h-[30px] rounded-full text-white flex items-center justify-center text-[13px] font-semibold" style={{ backgroundColor: category.color }}>
            {category.key}
          </div>
          <div>
            <div className="text-sm font-medium text-gray-900 dark:text-gray-100">{category.label} — Day {day}</div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400">{dateStr}{activeMetric ? ` · ${activeMetric.metric_name}` : ''}</div>
          </div>
        </div>
        {metricTabs}
        <div className="space-y-3">
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Actual Value{unit === '%' ? ' (%)' : ''}</label>
            <input
              type="number"
              step="any"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none"
              placeholder={category.key === 'S' ? '0' : '95.0'}
              autoFocus
            />
          </div>
          {wLabel && (
            <div>
              <label className="text-xs text-gray-500 mb-1 block">
                {wLabel}{wUnit ? ` (${wUnit})` : ''}
              </label>
              <input
                type="number"
                step="any"
                value={weightValue}
                onChange={(e) => setWeightValue(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none"
                placeholder="e.g. 5000"
              />
            </div>
          )}
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Notes (optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none"
              placeholder="Optional notes..."
            />
          </div>
          <div className="text-xs text-gray-400">Target: {targetDisplay}</div>
        </div>
        {saveMutation.isError && (
          <p className="mt-2 text-xs text-red-600">
            {(saveMutation.error as any)?.response?.data?.detail || 'Failed to save entry.'}
          </p>
        )}
        <div className="flex justify-end gap-2 mt-3">
          <button onClick={() => { setEditing(false); if (!entry) onClose() }} className="px-3 py-1.5 text-xs text-gray-600 hover:text-gray-800">Cancel</button>
          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || !value}
            className="px-3 py-1.5 text-xs text-white rounded-md disabled:opacity-50"
            style={{ backgroundColor: category.color }}
          >
            {saveMutation.isPending ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    )
  }

  // Read-only with edit button
  const color = STATUS_COLORS[entry!.status]
  const statusLabel = STATUS_LABELS[entry!.status]

  return (
    <div className="border-2 rounded-xl p-4 relative mb-5" style={{ borderColor: category.color }}>
      <button onClick={onClose} className="absolute top-2 right-3 text-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">&times;</button>
      <div className="flex items-center gap-2.5 mb-3.5">
        <div className="w-[30px] h-[30px] rounded-full text-white flex items-center justify-center text-[13px] font-semibold" style={{ backgroundColor: category.color }}>
          {category.key}
        </div>
        <div className="flex-1">
          <div className="text-sm font-medium text-gray-900 dark:text-gray-100">{category.label} — Day {day}</div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400">{dateStr}</div>
        </div>
        {cellId && canEnterData && (
          <button onClick={startEdit} className="p-1.5 text-gray-400 hover:text-sst-500 transition-colors" title="Edit entry">
            <Pencil className="w-4 h-4" />
          </button>
        )}
      </div>

      {metricTabs}

      {entry!.status !== 'green' && (
        <div className="mb-3 p-3 rounded-lg bg-red-50/50 dark:bg-red-900/10 border-l-[3px] border-red-500">
          <div className="text-xs font-medium text-red-600 dark:text-red-400 mb-0.5">Action required</div>
          <div className="text-xs text-gray-600 dark:text-gray-400">
            Investigate root cause and log corrective action for {category.label.toLowerCase()} deviation.
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2.5">
        <MetricCard label="Actual" value={`${entry!.actual}${unit}`} />
        <MetricCard label="Target" value={targetDisplay} />
        <MetricCard label="Status" value="" statusColor={color} statusLabel={statusLabel} />
      </div>

      {entry!.weight_value != null && wLabel && (
        <div className="mt-2.5 text-xs text-gray-500">
          {wLabel}: {entry!.weight_value.toLocaleString()} {wUnit || ''}
        </div>
      )}

      {entry!.status !== 'green' && (
        <div className="flex gap-2 mt-3.5">
          <button
            className="flex-1 py-2 px-3.5 text-xs font-medium rounded-lg border transition-colors"
            style={{ borderColor: category.color, color: category.color }}
          >
            Log corrective action
          </button>
          <button className="flex-1 py-2 px-3.5 text-xs font-medium rounded-lg border border-gray-200 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors">
            Root cause analysis
          </button>
        </div>
      )}
    </div>
  )
}
