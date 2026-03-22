import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createBulkKPIEntries } from '../../api/kpi'
import type { KPIBoardCategory, ScopeChildInfo } from '../../types'

interface Props {
  category: KPIBoardCategory
  day: number
  year: number
  month: number
  children: ScopeChildInfo[]
  onClose: () => void
}

export default function DeptEntryPanel({ category, day, year, month, children, onClose }: Props) {
  const qc = useQueryClient()
  const dateStr = new Date(year, month - 1, day).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
  const dateISO = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`

  // Only show cells (not other scope types)
  const cells = children.filter((c) => c.scope_type === 'cell')

  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    cells.forEach((c) => { init[c.id] = '' })
    return init
  })

  const [weights, setWeights] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    cells.forEach((c) => { init[c.id] = '' })
    return init
  })

  const saveMutation = useMutation({
    mutationFn: () => {
      const entries = cells
        .filter((c) => values[c.id] && values[c.id].trim() !== '')
        .map((c) => {
          const payload: Parameters<typeof createBulkKPIEntries>[0][0] = {
            cell_id: c.id,
            date: dateISO,
            actual_value: parseFloat(values[c.id]),
          }
          if (category.metric_id) {
            payload.metric_id = category.metric_id
          } else {
            payload.category_id = category.id
          }
          if (category.weight_label && weights[c.id]?.trim()) {
            payload.weight_value = parseFloat(weights[c.id])
          }
          return payload
        })
      if (entries.length === 0) return Promise.reject('No values entered')
      return createBulkKPIEntries(entries)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['scope-board'] })
      qc.invalidateQueries({ queryKey: ['scope-actions'] })
      onClose()
    },
  })

  const filledCount = cells.filter((c) => values[c.id] && values[c.id].trim() !== '').length
  const unit = category.key === 'S' ? '' : '%'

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
          <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
            {category.label} — Day {day}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400">{dateStr} &middot; Enter values per cell</div>
        </div>
      </div>

      <div className="space-y-2">
        {cells.map((cell) => (
          <div key={cell.id} className="flex items-center gap-3">
            <span className="text-xs text-gray-600 dark:text-gray-400 w-20 shrink-0 font-medium">{cell.name}</span>
            <input
              type="number"
              step="any"
              value={values[cell.id]}
              onChange={(e) => setValues({ ...values, [cell.id]: e.target.value })}
              className="flex-1 px-2.5 py-1.5 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none"
              placeholder={category.key === 'S' ? '0' : `Target: ${category.target.value}${unit}`}
            />
            {category.weight_label && (
              <input
                type="number"
                step="any"
                value={weights[cell.id]}
                onChange={(e) => setWeights({ ...weights, [cell.id]: e.target.value })}
                className="w-24 px-2.5 py-1.5 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none"
                placeholder={category.weight_unit || 'Weight'}
              />
            )}
          </div>
        ))}
      </div>

      {category.weight_label && (
        <div className="mt-2 text-[11px] text-gray-400">
          Weight: {category.weight_label}{category.weight_unit ? ` (${category.weight_unit})` : ''}
        </div>
      )}

      {saveMutation.isError && (
        <p className="mt-2 text-xs text-red-600">Failed to save. Check your access permissions.</p>
      )}

      <div className="flex justify-end gap-2 mt-3.5">
        <button onClick={onClose} className="px-3 py-1.5 text-xs text-gray-600 hover:text-gray-800">Cancel</button>
        <button
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending || filledCount === 0}
          className="px-3 py-1.5 text-xs text-white rounded-md disabled:opacity-50"
          style={{ backgroundColor: category.color }}
        >
          {saveMutation.isPending ? 'Saving...' : `Save ${filledCount} Cell${filledCount !== 1 ? 's' : ''}`}
        </button>
      </div>
    </div>
  )
}
