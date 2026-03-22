import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { X, Save, FileText, Target } from 'lucide-react'
import { getMetricDefinitions, updateMetricDefinition } from '../../api/metrics'
import type { MetricDefinition } from '../../api/metrics'

interface Props {
  onClose: () => void
}

export default function SettingsPanel({ onClose }: Props) {
  const qc = useQueryClient()
  const { data: metrics, isLoading } = useQuery({
    queryKey: ['metric-definitions'],
    queryFn: getMetricDefinitions,
  })

  const [tab, setTab] = useState<'definitions' | 'targets'>('definitions')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { operational_definition?: string | null } }) =>
      updateMetricDefinition(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['metric-definitions'] })
      setEditingId(null)
    },
  })

  const startEdit = (metric: MetricDefinition) => {
    setEditingId(metric.id)
    setEditValue(metric.operational_definition || '')
  }

  const saveEdit = () => {
    if (!editingId) return
    updateMutation.mutate({
      id: editingId,
      data: { operational_definition: editValue || null },
    })
  }

  // Group metrics by category
  const grouped = (metrics ?? []).reduce<Record<string, MetricDefinition[]>>((acc, m) => {
    const cat = m.category_name || 'Uncategorized'
    if (!acc[cat]) acc[cat] = []
    acc[cat].push(m)
    return acc
  }, {})

  const CATEGORY_COLORS: Record<string, string> = {
    Safety: '#16a34a',
    Quality: '#2563eb',
    Delivery: '#7c3aed',
    Productivity: '#d97706',
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />

      {/* Panel */}
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 shadow-xl flex flex-col h-full">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700/50">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Board Settings</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 dark:border-gray-700/50">
          <button
            onClick={() => setTab('definitions')}
            className={`flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium border-b-2 -mb-px transition-colors ${
              tab === 'definitions' ? 'border-sst-500 text-sst-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Operational Definitions
          </button>
          <button
            onClick={() => setTab('targets')}
            className={`flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium border-b-2 -mb-px transition-colors ${
              tab === 'targets' ? 'border-sst-500 text-sst-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            Targets & Thresholds
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {isLoading ? (
            <div className="text-sm text-gray-400 text-center py-8">Loading metrics...</div>
          ) : tab === 'definitions' ? (
            <div className="space-y-5">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Define how each metric is measured. These definitions are visible to all board users.
              </p>
              {Object.entries(grouped).map(([catName, catMetrics]) => (
                <div key={catName}>
                  <div className="flex items-center gap-2 mb-2.5">
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[9px] font-semibold"
                      style={{ backgroundColor: CATEGORY_COLORS[catName] || '#6b7280' }}
                    >
                      {catName[0]}
                    </div>
                    <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{catName}</span>
                  </div>
                  <div className="space-y-2.5 ml-7">
                    {catMetrics.map((metric) => (
                      <div key={metric.id} className="border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-medium text-gray-900 dark:text-gray-100">
                            {metric.name}
                            <span className="ml-1.5 text-gray-400 font-normal">({metric.short_code})</span>
                          </span>
                          {editingId !== metric.id && (
                            <button
                              onClick={() => startEdit(metric)}
                              className="text-[10px] text-sst-500 hover:text-sst-600 font-medium"
                            >
                              Edit
                            </button>
                          )}
                        </div>

                        {editingId === metric.id ? (
                          <div className="space-y-2">
                            <textarea
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              rows={3}
                              className="w-full px-2.5 py-2 text-xs border border-gray-300 dark:border-gray-600 rounded-md focus:ring-2 focus:ring-sst-500 outline-none resize-none dark:bg-slate-800 dark:text-gray-200"
                              placeholder="Describe how this metric is measured, data sources, frequency..."
                              autoFocus
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                onClick={() => setEditingId(null)}
                                className="px-2.5 py-1 text-[10px] text-gray-500 hover:text-gray-700"
                              >
                                Cancel
                              </button>
                              <button
                                onClick={saveEdit}
                                disabled={updateMutation.isPending}
                                className="flex items-center gap-1 px-2.5 py-1 text-[10px] text-white bg-sst-500 rounded-md hover:bg-sst-600 disabled:opacity-50"
                              >
                                <Save className="w-3 h-3" />
                                {updateMutation.isPending ? 'Saving...' : 'Save'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
                            {metric.operational_definition || 'No definition set. Click Edit to add one.'}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-5">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Targets determine green/red status for each metric.
                To modify targets, use the <a href="/admin/metrics" className="text-sst-500 hover:text-sst-600">Metrics</a> admin page.
              </p>
              {Object.entries(grouped).map(([catName, catMetrics]) => (
                <div key={catName}>
                  <div className="flex items-center gap-2 mb-2.5">
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[9px] font-semibold"
                      style={{ backgroundColor: CATEGORY_COLORS[catName] || '#6b7280' }}
                    >
                      {catName[0]}
                    </div>
                    <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{catName}</span>
                  </div>
                  <div className="space-y-2 ml-7">
                    {catMetrics.map((metric) => (
                      <div key={metric.id} className="border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                        <div className="text-xs font-medium text-gray-900 dark:text-gray-100 mb-1.5">
                          {metric.name}
                          <span className="ml-1.5 text-gray-400 font-normal">
                            {metric.unit} · {metric.direction === 'higher_is_better' ? 'Higher is better' : 'Lower is better'}
                          </span>
                        </div>
                        <div className="flex gap-4 text-[11px]">
                          <span className="text-gray-500">Rollup: <span className="text-gray-700 dark:text-gray-300 font-medium">{metric.rollup_method}</span></span>
                          {metric.formula && (
                            <span className="text-gray-500">Formula: <code className="text-gray-700 dark:text-gray-300 font-mono text-[10px]">{metric.formula}</code></span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
