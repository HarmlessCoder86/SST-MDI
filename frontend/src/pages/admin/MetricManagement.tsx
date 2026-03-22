import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getMetricDefinitions, createMetricDefinition, updateMetricDefinition, validateFormula } from '../../api/metrics'
import type { MetricDefinition, MetricDefinitionCreate } from '../../api/metrics'
import { Plus, Pencil, FlaskConical, Check, X, ChevronDown, ChevronRight, Settings2 } from 'lucide-react'
import TargetEditor from '../../components/admin/TargetEditor'

const LEVELS = [
  { key: 'applies_to_cell', label: 'Cell' },
  { key: 'applies_to_department', label: 'Dept' },
  { key: 'applies_to_facility', label: 'Facility' },
  { key: 'applies_to_region', label: 'Region' },
  { key: 'applies_to_organization', label: 'Org' },
] as const

type LevelKey = typeof LEVELS[number]['key']

interface FormState {
  name: string
  short_code: string
  category_id: string
  direction: string
  unit: string
  applies_to_cell: boolean
  applies_to_department: boolean
  applies_to_facility: boolean
  applies_to_region: boolean
  applies_to_organization: boolean
  formula: string
  rollup_method: string
  sort_order: number
  is_primary: boolean
}

const emptyForm: FormState = {
  name: '', short_code: '', category_id: '', direction: 'higher_is_better',
  unit: '%', applies_to_cell: true, applies_to_department: true,
  applies_to_facility: true, applies_to_region: true, applies_to_organization: true,
  formula: '', rollup_method: 'weighted_avg', sort_order: 0, is_primary: false,
}

export default function MetricManagement() {
  const qc = useQueryClient()
  const { data: metrics, isLoading } = useQuery({ queryKey: ['metrics'], queryFn: getMetricDefinitions })
  const [showCreate, setShowCreate] = useState(false)
  const [editMetric, setEditMetric] = useState<MetricDefinition | null>(null)
  const [form, setForm] = useState<FormState>({ ...emptyForm })
  const [formulaError, setFormulaError] = useState<string | null>(null)
  const [expandedMetricId, setExpandedMetricId] = useState<string | null>(null)
  const [showAdvanced, setShowAdvanced] = useState(false)

  // Get unique categories from metrics
  const categories = metrics
    ? [...new Map(metrics.map(m => [m.category_id, m.category_name || 'Unknown'])).entries()]
    : []

  const createMutation = useMutation({
    mutationFn: () => createMetricDefinition({
      ...form,
      formula: form.formula || null,
    } as MetricDefinitionCreate),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['metrics'] })
      setShowCreate(false)
      setForm({ ...emptyForm })
    },
  })

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editMetric) return Promise.reject()
      return updateMetricDefinition(editMetric.id, {
        name: form.name,
        direction: form.direction,
        unit: form.unit,
        applies_to_cell: form.applies_to_cell,
        applies_to_department: form.applies_to_department,
        applies_to_facility: form.applies_to_facility,
        applies_to_region: form.applies_to_region,
        applies_to_organization: form.applies_to_organization,
        formula: form.formula || null,
        rollup_method: form.rollup_method,
        sort_order: form.sort_order,
        is_primary: form.is_primary,
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['metrics'] })
      setEditMetric(null)
      setForm({ ...emptyForm })
    },
  })

  const openEdit = (m: MetricDefinition) => {
    setEditMetric(m)
    setForm({
      name: m.name,
      short_code: m.short_code,
      category_id: m.category_id,
      direction: m.direction,
      unit: m.unit,
      applies_to_cell: m.applies_to_cell,
      applies_to_department: m.applies_to_department,
      applies_to_facility: m.applies_to_facility,
      applies_to_region: m.applies_to_region,
      applies_to_organization: m.applies_to_organization,
      formula: m.formula || '',
      rollup_method: m.rollup_method,
      sort_order: m.sort_order,
      is_primary: m.is_primary,
    })
    setFormulaError(null)
  }

  const handleValidateFormula = async () => {
    if (!form.formula) {
      setFormulaError(null)
      return
    }
    try {
      const result = await validateFormula(form.formula)
      setFormulaError(result.is_valid ? null : result.error)
    } catch {
      setFormulaError('Failed to validate formula')
    }
  }

  const levelDot = (active: boolean) => (
    <span className={`inline-block w-2 h-2 rounded-full ${active ? 'bg-green-500' : 'bg-gray-200'}`} />
  )

  if (isLoading) return <div className="text-sm text-gray-500">Loading...</div>

  // Group metrics by category
  const grouped = new Map<string, MetricDefinition[]>()
  for (const m of metrics || []) {
    const key = m.category_name || 'Uncategorized'
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(m)
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-900">Metric Definitions</h1>
        <button
          onClick={() => { setShowCreate(true); setForm({ ...emptyForm }); setShowAdvanced(false) }}
          className="flex items-center gap-1.5 bg-sst-500 text-white px-3 py-2 rounded-md text-sm font-medium hover:bg-sst-600"
        >
          <Plus className="w-4 h-4" /> Add Metric
        </button>
      </div>

      {[...grouped.entries()].map(([catName, catMetrics]) => (
        <div key={catName} className="mb-6">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">{catName}</h2>
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left">
                <tr>
                  <th className="px-4 py-2 font-medium text-gray-500">Metric</th>
                  <th className="px-4 py-2 font-medium text-gray-500">Code</th>
                  <th className="px-4 py-2 font-medium text-gray-500">Unit</th>
                  <th className="px-4 py-2 font-medium text-gray-500">Direction</th>
                  <th className="px-4 py-2 font-medium text-gray-500 text-center">Levels</th>
                  <th className="px-4 py-2 font-medium text-gray-500">Formula</th>
                  <th className="px-4 py-2 font-medium text-gray-500 w-16"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {catMetrics.map((m) => {
                  const isExpanded = expandedMetricId === m.id
                  return (
                    <tr key={m.id} className="group">
                      <td colSpan={7} className="p-0">
                        <div
                          className="grid hover:bg-gray-50 cursor-pointer items-center"
                          style={{ gridTemplateColumns: '1fr 80px 60px 80px 140px 160px 48px' }}
                          onClick={() => setExpandedMetricId(isExpanded ? null : m.id)}
                        >
                          <div className="px-4 py-2 font-medium text-gray-900 flex items-center gap-1.5">
                            {isExpanded ? <ChevronDown className="w-3 h-3 text-gray-400" /> : <ChevronRight className="w-3 h-3 text-gray-400" />}
                            {m.name}
                            {m.is_primary && (
                              <span className="ml-1 text-[9px] px-1.5 py-0.5 rounded-full bg-sst-100 text-sst-600 font-medium">PRIMARY</span>
                            )}
                          </div>
                          <div className="px-4 py-2 text-gray-500 font-mono text-xs">{m.short_code}</div>
                          <div className="px-4 py-2 text-gray-500 text-xs">{m.unit}</div>
                          <div className="px-4 py-2 text-gray-500 text-xs">
                            {m.direction === 'higher_is_better' ? '↑ Higher' : '↓ Lower'}
                          </div>
                          <div className="px-4 py-2">
                            <div className="flex items-center justify-center gap-1.5">
                              {LEVELS.map(({ key, label }) => (
                                <span key={key} title={label} className="flex flex-col items-center">
                                  {levelDot(m[key])}
                                  <span className="text-[9px] text-gray-400 mt-0.5">{label[0]}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                          <div className="px-4 py-2 text-gray-500 font-mono text-xs truncate">
                            {m.formula || '—'}
                          </div>
                          <div className="px-4 py-2">
                            <button onClick={(e) => { e.stopPropagation(); openEdit(m) }} className="p-1 text-gray-400 hover:text-sst-500">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {isExpanded && (
                          <TargetEditor metricId={m.id} metricName={m.name} />
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {(metrics?.length === 0) && (
        <div className="text-sm text-gray-400 text-center py-12">No metric definitions yet.</div>
      )}

      {/* Create / Edit Modal */}
      {(showCreate || editMetric) && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-lg p-5">
            <h3 className="font-medium text-gray-900 mb-4">
              {editMetric ? `Edit: ${editMetric.name}` : 'Create New Metric'}
            </h3>
            <div className="space-y-4">
              {/* Category selector (create only) — first so user picks context */}
              {!editMetric && categories.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">SQDP Category</label>
                  <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none">
                    <option value="">Select category...</option>
                    {categories.map(([id, name]) => (
                      <option key={id} value={id}>{name}</option>
                    ))}
                  </select>
                  <p className="mt-0.5 text-[10px] text-gray-400">Safety, Quality, Delivery, or Productivity</p>
                </div>
              )}

              {/* Name & Abbreviation */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Metric Name</label>
                  <input placeholder="e.g. Near Miss Reports" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none" />
                  <p className="mt-0.5 text-[10px] text-gray-400">Full name displayed on the board</p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Abbreviation</label>
                  <input placeholder="e.g. NMR" value={form.short_code} onChange={(e) => setForm({ ...form, short_code: e.target.value })} disabled={!!editMetric} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none disabled:bg-gray-50" />
                  <p className="mt-0.5 text-[10px] text-gray-400">2-5 letter code shown in tabs (e.g. NCR, TRIR, OTD)</p>
                </div>
              </div>

              {/* Goal & Unit — side by side */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Goal</label>
                  <select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none">
                    <option value="higher_is_better">Hit or exceed target</option>
                    <option value="lower_is_better">Stay at or below target</option>
                  </select>
                  <p className="mt-0.5 text-[10px] text-gray-400">
                    {form.direction === 'higher_is_better'
                      ? 'Green when value meets or exceeds target (e.g. quality %, on-time %)'
                      : 'Green when value is at or below target (e.g. incidents, defects)'}
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Unit of Measure</label>
                  <select
                    value={['%', 'count', 'hours', 'minutes', 'ppm', 'ratio'].includes(form.unit) ? form.unit : '__custom__'}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setForm({ ...form, unit: '' })
                      } else {
                        setForm({ ...form, unit: e.target.value })
                      }
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none"
                  >
                    <option value="%">% (Percentage)</option>
                    <option value="count">Count</option>
                    <option value="hours">Hours</option>
                    <option value="minutes">Minutes</option>
                    <option value="ppm">PPM (Parts per million)</option>
                    <option value="ratio">Ratio</option>
                    <option value="__custom__">Custom...</option>
                  </select>
                  {!['%', 'count', 'hours', 'minutes', 'ppm', 'ratio'].includes(form.unit) && (
                    <input autoFocus placeholder="Type custom unit..." value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="mt-1 w-full px-3 py-1.5 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none" />
                  )}
                </div>
              </div>

              {/* Primary toggle */}
              <div className="bg-gray-50 rounded-lg px-3 py-2.5">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.is_primary}
                    onChange={(e) => setForm({ ...form, is_primary: e.target.checked })}
                    className="rounded border-gray-300"
                  />
                  <span className="text-gray-700 font-medium">Primary metric</span>
                </label>
                <p className="mt-1 text-[10px] text-gray-400 ml-6">Shows by default on the SQDP board. Other metrics in this category appear as tabs. Only one primary per category.</p>
              </div>

              {/* Advanced toggle */}
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5" />
                {showAdvanced ? 'Hide' : 'Show'} advanced options
                {showAdvanced ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              </button>

              {showAdvanced && (
                <div className="space-y-4 border-t border-gray-100 pt-4">
                  {/* Level applicability */}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Tracked At</label>
                    <div className="flex gap-4 py-1">
                      {LEVELS.map(({ key, label }) => (
                        <label key={key} className="flex items-center gap-1.5 text-sm text-gray-700">
                          <input
                            type="checkbox"
                            checked={form[key]}
                            onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                            className="rounded border-gray-300"
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                    <p className="mt-0.5 text-[10px] text-gray-400">Which org levels this metric is tracked at. Cell = direct entry, higher levels = rolled up automatically.</p>
                  </div>

                  {/* Formula */}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Formula (Computed Metrics Only)</label>
                    <div className="flex gap-2">
                      <input
                        placeholder="e.g. quality_rate * delivery_rate / 100"
                        value={form.formula}
                        onChange={(e) => { setForm({ ...form, formula: e.target.value }); setFormulaError(null) }}
                        className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm font-mono focus:ring-2 focus:ring-sst-500 outline-none"
                      />
                      <button
                        onClick={handleValidateFormula}
                        className="px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-600 hover:bg-gray-50"
                        title="Validate formula"
                      >
                        <FlaskConical className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="mt-0.5 text-[10px] text-gray-400">Leave blank for metrics entered manually. Only use for calculated metrics like OEE — reference other metrics by their abbreviation.</p>
                    {formulaError && <p className="mt-1 text-xs text-red-600">{formulaError}</p>}
                  </div>

                  {/* Rollup method */}
                  {!form.formula && (
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Rollup Method</label>
                      <select value={form.rollup_method} onChange={(e) => setForm({ ...form, rollup_method: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none">
                        <option value="weighted_avg">Weighted Average — combines child values by production volume</option>
                        <option value="sum">Sum — adds up all child values</option>
                        <option value="min">Minimum — takes the lowest child value</option>
                        <option value="max">Maximum — takes the highest child value</option>
                      </select>
                      <p className="mt-0.5 text-[10px] text-gray-400">How cell values are combined when viewed at department, facility, region, or org level.</p>
                    </div>
                  )}

                  {/* Sort Order */}
                  <div className="w-32">
                    <label className="block text-xs font-medium text-gray-700 mb-1">Sort Order</label>
                    <input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: parseInt(e.target.value) || 0 })} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-sst-500 outline-none" />
                    <p className="mt-0.5 text-[10px] text-gray-400">Display order within category</p>
                  </div>
                </div>
              )}
            </div>

            {(createMutation.isError || updateMutation.isError) && (
              <p className="mt-2 text-xs text-red-600">Failed to save. Check inputs.</p>
            )}

            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => { setShowCreate(false); setEditMetric(null); setForm({ ...emptyForm }); setShowAdvanced(false) }} className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
              <button
                onClick={() => editMetric ? updateMutation.mutate() : createMutation.mutate()}
                disabled={(editMetric ? updateMutation.isPending : createMutation.isPending) || !form.name || (!editMetric && !form.category_id)}
                className="px-3 py-1.5 text-sm bg-sst-500 text-white rounded-md hover:bg-sst-600 disabled:opacity-50"
              >
                {(editMetric ? updateMutation.isPending : createMutation.isPending) ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
