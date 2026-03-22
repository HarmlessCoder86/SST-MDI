import { useState, useMemo } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ClipboardEdit, ChevronDown, Check, Loader2 } from 'lucide-react'
import { useOrgHierarchy } from '../hooks/useOrgHierarchy'
import { useDataEntry } from '../hooks/useDataEntry'
import { submitDataEntry, type KPIEntryPayload } from '../api/kpi'

function formatDate(d: Date) {
  return d.toISOString().split('T')[0]
}

export default function DataEntry() {
  const { data: hierarchy } = useOrgHierarchy()
  const qc = useQueryClient()

  const [selectedCellId, setSelectedCellId] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState(formatDate(new Date()))
  const [cellPickerOpen, setCellPickerOpen] = useState(false)

  // Build flat cell list from hierarchy
  const cellList = useMemo(() => {
    if (!hierarchy) return []
    const cells: { id: string; name: string; path: string }[] = []
    for (const org of hierarchy) {
      for (const region of org.regions) {
        for (const facility of region.facilities) {
          for (const dept of facility.departments) {
            for (const cell of dept.cells) {
              cells.push({
                id: cell.id,
                name: cell.name,
                path: `${facility.name} / ${dept.name}`,
              })
            }
          }
        }
      }
    }
    return cells
  }, [hierarchy])

  const selectedCell = cellList.find((c) => c.id === selectedCellId)
  const { data: formData, isLoading } = useDataEntry(selectedCellId, selectedDate)

  // Form state: metric_id -> { value, weight, notes }
  const [formValues, setFormValues] = useState<Record<string, { value: string; weight: string; notes: string }>>({})

  // Initialize form values when data loads
  const metricsKey = formData?.metrics.map((m) => m.metric_id).join(',') ?? ''
  useMemo(() => {
    if (!formData) return
    const init: typeof formValues = {}
    for (const m of formData.metrics) {
      init[m.metric_id] = {
        value: m.current_value != null ? String(m.current_value) : '',
        weight: m.current_weight != null ? String(m.current_weight) : '',
        notes: m.current_notes ?? '',
      }
    }
    setFormValues(init)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metricsKey, selectedDate])

  const updateField = (metricId: string, field: 'value' | 'weight' | 'notes', val: string) => {
    setFormValues((prev) => ({
      ...prev,
      [metricId]: { ...prev[metricId], [field]: val },
    }))
  }

  const filledCount = Object.values(formValues).filter((v) => v.value.trim() !== '').length

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!selectedCellId || !formData) return Promise.reject('No cell or data')
      const entries: KPIEntryPayload[] = formData.metrics
        .filter((m) => formValues[m.metric_id]?.value.trim())
        .map((m) => {
          const fv = formValues[m.metric_id]
          const payload: KPIEntryPayload = {
            cell_id: selectedCellId,
            metric_id: m.metric_id,
            date: selectedDate,
            actual_value: parseFloat(fv.value),
            notes: fv.notes || undefined,
          }
          if (m.weight_label && fv.weight.trim()) {
            payload.weight_value = parseFloat(fv.weight)
          }
          return payload
        })
      return submitDataEntry(entries)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['data-entry'] })
      qc.invalidateQueries({ queryKey: ['board'] })
    },
  })

  // Group metrics by category
  const grouped = useMemo(() => {
    if (!formData) return []
    const map = new Map<string, typeof formData.metrics>()
    for (const m of formData.metrics) {
      const group = map.get(m.category_key) ?? []
      group.push(m)
      map.set(m.category_key, group)
    }
    return Array.from(map.entries())
  }, [formData])

  return (
    <div className="max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-2 mb-6">
        <ClipboardEdit className="w-5 h-5 text-gray-400" />
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Data Entry</h1>
      </div>

      {/* Cell + Date Picker */}
      <div className="flex gap-3 mb-6">
        <div className="relative flex-1">
          <button
            onClick={() => setCellPickerOpen(!cellPickerOpen)}
            className="w-full flex items-center justify-between px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100"
          >
            <span className={selectedCell ? '' : 'text-gray-400'}>
              {selectedCell ? `${selectedCell.name} — ${selectedCell.path}` : 'Select a cell...'}
            </span>
            <ChevronDown className="w-4 h-4 text-gray-400" />
          </button>
          {cellPickerOpen && (
            <div className="absolute top-full left-0 mt-1 w-full bg-white dark:bg-slate-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg z-50 max-h-60 overflow-y-auto">
              {cellList.map((cell) => (
                <button
                  key={cell.id}
                  onClick={() => { setSelectedCellId(cell.id); setCellPickerOpen(false) }}
                  className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                    cell.id === selectedCellId
                      ? 'bg-sst-50 dark:bg-sst-900/20 text-sst-600 font-medium'
                      : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <div className="font-medium">{cell.name}</div>
                  <div className="text-[11px] text-gray-400">{cell.path}</div>
                </button>
              ))}
            </div>
          )}
        </div>
        <input
          type="date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100"
        />
      </div>

      {/* Loading */}
      {isLoading && selectedCellId && (
        <div className="flex items-center justify-center py-12 text-gray-400 text-sm">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading metrics...
        </div>
      )}

      {/* No cell selected */}
      {!selectedCellId && (
        <div className="text-center py-12 text-gray-400 text-sm">Select a cell to begin entering data.</div>
      )}

      {/* Metric groups */}
      {formData && grouped.map(([catKey, metrics]) => (
        <div key={catKey} className="mb-5">
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-t-lg text-white text-sm font-medium"
            style={{ backgroundColor: metrics[0].category_color }}
          >
            <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-xs font-bold">{catKey}</span>
            {catKey === 'S' ? 'Safety' : catKey === 'Q' ? 'Quality' : catKey === 'D' ? 'Delivery' : 'Productivity'}
          </div>
          <div className="border border-t-0 border-gray-200 dark:border-gray-700 rounded-b-lg divide-y divide-gray-100 dark:divide-gray-700/50">
            {metrics.map((m) => {
              const fv = formValues[m.metric_id] ?? { value: '', weight: '', notes: '' }
              return (
                <div key={m.metric_id} className="px-4 py-3">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{m.metric_name}</span>
                      <span className="text-xs text-gray-400 ml-2">({m.unit})</span>
                    </div>
                    {m.target_value != null && (
                      <span className="text-xs text-gray-400">
                        Target: {m.target_value}{m.unit === '%' ? '%' : ` ${m.unit}`}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-3 items-center">
                    <div className="flex-1">
                      <input
                        type="number"
                        step="any"
                        value={fv.value}
                        onChange={(e) => updateField(m.metric_id, 'value', e.target.value)}
                        placeholder={m.unit === 'count' ? '0' : 'Value'}
                        className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-slate-800 focus:ring-2 focus:ring-sst-500 outline-none"
                      />
                    </div>
                    {m.weight_label && (
                      <div className="w-32">
                        <input
                          type="number"
                          step="any"
                          value={fv.weight}
                          onChange={(e) => updateField(m.metric_id, 'weight', e.target.value)}
                          placeholder={m.weight_label}
                          className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-slate-800 focus:ring-2 focus:ring-sst-500 outline-none"
                        />
                        <div className="text-[10px] text-gray-400 mt-0.5">{m.weight_label}{m.weight_unit ? ` (${m.weight_unit})` : ''}</div>
                      </div>
                    )}
                    <div className="w-40">
                      <input
                        type="text"
                        value={fv.notes}
                        onChange={(e) => updateField(m.metric_id, 'notes', e.target.value)}
                        placeholder="Notes"
                        className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-slate-800 focus:ring-2 focus:ring-sst-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ))}

      {/* Save All */}
      {formData && (
        <div className="flex items-center justify-between py-4">
          {saveMutation.isSuccess && (
            <div className="flex items-center gap-1.5 text-sm text-green-600">
              <Check className="w-4 h-4" /> Saved successfully
            </div>
          )}
          {saveMutation.isError && (
            <div className="text-sm text-red-600">Failed to save. Check permissions.</div>
          )}
          {!saveMutation.isSuccess && !saveMutation.isError && <div />}
          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || filledCount === 0}
            className="px-5 py-2 text-sm font-medium text-white bg-sst-500 rounded-lg hover:bg-sst-600 disabled:opacity-50 transition-colors"
          >
            {saveMutation.isPending ? 'Saving...' : `Save All (${filledCount} metric${filledCount !== 1 ? 's' : ''})`}
          </button>
        </div>
      )}
    </div>
  )
}
