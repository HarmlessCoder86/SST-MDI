import { useState } from 'react'
import type { KPIActionItem } from '../../types'

const STATUS_COLORS = { green: '#22c55e', red: '#ef4444' }

interface Props {
  items: KPIActionItem[]
  onSelect: (cat: string, day: number) => void
}

export default function ActionItemsTable({ items, onSelect }: Props) {
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? items : items.slice(0, 8)
  const criticalCount = items.filter((i) => i.status === 'red').length

  return (
    <div className="mb-5">
      <div className="flex items-center justify-between mb-2.5">
        <div className="text-[13px] font-medium text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <svg className="w-4 h-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          </svg>
          Action items
        </div>
        {criticalCount > 0 && (
          <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-red-50 dark:bg-red-900/20 text-red-500">
            {criticalCount} critical
          </span>
        )}
      </div>

      <div className="border border-gray-200 dark:border-gray-700/50 rounded-xl overflow-hidden">
        {/* Header */}
        <div className="grid grid-cols-[36px_1fr_60px_70px_80px] gap-3 px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border-b border-gray-200 dark:border-gray-700/50 text-[10px] font-medium text-gray-400 dark:text-gray-500">
          <div />
          <div>Issue</div>
          <div>Day</div>
          <div>Actual</div>
          <div>Status</div>
        </div>

        {/* Rows */}
        {visible.map((item, i) => {
          const unit = item.category_key === 'S' ? '' : '%'
          return (
            <div
              key={`${item.category_key}-${item.day}-${i}`}
              className="grid grid-cols-[36px_1fr_60px_70px_80px] gap-3 px-3.5 py-2.5 border-b border-gray-200 dark:border-gray-700/50 last:border-b-0 items-center cursor-pointer hover:bg-gray-50 dark:hover:bg-slate-800/50 transition-colors"
              onClick={() => onSelect(item.category_key, item.day)}
            >
              <div>
                <div
                  className="w-[22px] h-[22px] rounded-full text-white flex items-center justify-center text-[9px] font-semibold"
                  style={{ backgroundColor: item.category_color }}
                >
                  {item.category_key}
                </div>
              </div>
              <div className="text-xs text-gray-900 dark:text-gray-100">{item.category_label} deviation</div>
              <div className="text-[11px] text-gray-500">Day {item.day}</div>
              <div className="text-xs font-medium text-gray-900 dark:text-gray-100">{item.actual}{unit}</div>
              <div className="flex items-center gap-1 text-[11px] font-medium" style={{ color: STATUS_COLORS[item.status] }}>
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[item.status] }} />
                Miss
              </div>
            </div>
          )
        })}

        {/* Show more */}
        {!showAll && items.length > 8 && (
          <div
            className="px-3.5 py-2.5 text-[11px] text-gray-400 cursor-pointer hover:text-gray-600"
            onClick={() => setShowAll(true)}
          >
            +{items.length - 8} more items
          </div>
        )}
      </div>
    </div>
  )
}
