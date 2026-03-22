import { useState } from 'react'
import type { KPIBoardCategory, BoardMetricInfo } from '../../types'
import MiniBarChart from './MiniBarChart'

const STATUS_COLORS = { green: '#22c55e', red: '#ef4444' }

interface Props {
  category: KPIBoardCategory
}

export default function GaugeCard({ category }: Props) {
  const { key, label, color, metrics } = category
  const hasMultipleMetrics = metrics && metrics.length > 1

  // Track which metric tab is active (default to primary)
  const [activeIdx, setActiveIdx] = useState(() => {
    if (!metrics || metrics.length <= 1) return 0
    const primaryIdx = metrics.findIndex((m) => m.is_primary)
    return primaryIdx >= 0 ? primaryIdx : 0
  })

  // Use the active metric's data, or fall back to category-level convenience fields
  const active: BoardMetricInfo | null = metrics?.[activeIdx] ?? null
  const summary = active?.summary ?? category.summary
  const entries = active?.entries ?? category.entries
  const { green, red, total_days, pct_on_target } = summary

  // Donut ring math
  const r = 54
  const circ = 2 * Math.PI * r
  const gLen = total_days ? (green / total_days) * circ : 0
  const rLen = total_days ? (red / total_days) * circ : 0

  return (
    <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-gray-700/50 rounded-xl p-4 text-center">
      {/* Header */}
      <div className="flex items-center justify-center gap-2 mb-2">
        <div
          className="w-[26px] h-[26px] rounded-full text-white flex items-center justify-center text-xs font-semibold"
          style={{ backgroundColor: color }}
        >
          {key}
        </div>
        <span className="text-xs font-medium" style={{ color }}>{label}</span>
      </div>

      {/* Metric tabs */}
      {hasMultipleMetrics && (
        <div className="flex justify-center gap-1 mb-2">
          {metrics!.map((m, i) => (
            <button
              key={m.metric_id}
              onClick={() => setActiveIdx(i)}
              className={`px-2 py-0.5 text-[10px] rounded-full transition-colors ${
                i === activeIdx
                  ? 'text-white font-medium'
                  : 'text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600'
              }`}
              style={i === activeIdx ? { backgroundColor: color } : {}}
              title={m.metric_name}
            >
              {m.short_code}
            </button>
          ))}
        </div>
      )}

      {/* Donut */}
      <div className="relative w-[130px] h-[130px] mx-auto mb-2.5">
        <svg viewBox="0 0 130 130" width={130} height={130}>
          <circle cx={65} cy={65} r={r} fill="none" stroke="currentColor" strokeWidth={15}
            className="text-gray-100 dark:text-gray-700" />
          <circle cx={65} cy={65} r={r} fill="none" stroke={STATUS_COLORS.green} strokeWidth={15}
            strokeDasharray={`${gLen} ${circ - gLen}`} strokeDashoffset={circ * 0.25} />
          <circle cx={65} cy={65} r={r} fill="none" stroke={STATUS_COLORS.red} strokeWidth={15}
            strokeDasharray={`${rLen} ${circ - rLen}`} strokeDashoffset={circ * 0.25 - gLen} />
        </svg>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
          <div className="text-[28px] font-semibold text-gray-900 dark:text-gray-100">{pct_on_target}%</div>
          <div className="text-[10px] text-gray-400">on target</div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex justify-center gap-3 text-[11px] text-gray-500 dark:text-gray-400 mb-3">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full inline-block" style={{ background: STATUS_COLORS.green }} />{green}
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full inline-block" style={{ background: STATUS_COLORS.red }} />{red}
        </span>
      </div>

      {/* Mini bar chart */}
      <div className="h-[55px]">
        <MiniBarChart entries={entries} categoryKey={key} />
      </div>
    </div>
  )
}
