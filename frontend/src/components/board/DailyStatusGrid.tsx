import type { KPIBoardCategory } from '../../types'

const STATUS_COLORS = { green: '#22c55e', red: '#ef4444' }
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

interface Props {
  categories: KPIBoardCategory[]
  year: number
  month: number
  selectedDay: { cat: string; day: number } | null
  onSelect: (cat: string, day: number) => void
}

export default function DailyStatusGrid({ categories, year, month, selectedDay, onSelect }: Props) {
  const daysInMonth = new Date(year, month, 0).getDate()
  const today = new Date()
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() + 1 === month
  const todayDay = isCurrentMonth ? today.getDate() : -1

  // Build a date->entry lookup per category
  const entryMap: Record<string, Record<number, { status: 'green' | 'red' }>> = {}
  categories.forEach((cat) => {
    entryMap[cat.key] = {}
    cat.entries.forEach((e) => {
      const d = new Date(e.date).getDate()
      entryMap[cat.key][d] = { status: e.status }
    })
  })

  return (
    <div className="mb-6">
      <div className="text-[13px] font-medium text-gray-900 dark:text-gray-100 mb-3.5 flex items-center gap-2">
        <svg className="w-4 h-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <rect x={3} y={4} width={18} height={18} rx={2} />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
        Daily status grid
      </div>

      <div className="border border-gray-200 dark:border-gray-700/50 rounded-xl overflow-x-auto">
        <div className="min-w-[700px]">
          {/* Header row */}
          <div
            className="grid items-center bg-gray-50 dark:bg-slate-800 border-b border-gray-200 dark:border-gray-700/50"
            style={{ gridTemplateColumns: `80px repeat(${daysInMonth}, minmax(18px, 1fr))` }}
          >
            <div className="p-1.5" />
            {Array.from({ length: daysInMonth }, (_, i) => {
              const d = i + 1
              const dow = new Date(year, month - 1, d).getDay()
              const isWeekend = dow === 0 || dow === 6
              const isToday = d === todayDay
              return (
                <div
                  key={d}
                  className={`text-center py-1 text-[9px] leading-tight ${
                    isToday ? 'text-gray-900 dark:text-gray-100 font-semibold'
                    : isWeekend ? 'text-gray-300 dark:text-gray-600 opacity-50'
                    : 'text-gray-500 dark:text-gray-400'
                  }`}
                >
                  {DOW[dow]}<br />{d}
                </div>
              )
            })}
          </div>

          {/* Data rows */}
          {categories.map((cat) => (
            <div
              key={cat.key}
              className="grid items-center border-b border-gray-200 dark:border-gray-700/50 last:border-b-0"
              style={{ gridTemplateColumns: `80px repeat(${daysInMonth}, minmax(18px, 1fr))` }}
            >
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-gray-50 dark:bg-slate-800">
                <div
                  className="w-5 h-5 rounded-full text-white flex items-center justify-center text-[9px] font-semibold shrink-0"
                  style={{ backgroundColor: cat.color }}
                >
                  {cat.key}
                </div>
                <span className="text-[11px] font-medium text-gray-700 dark:text-gray-300">{cat.label}</span>
              </div>

              {Array.from({ length: daysInMonth }, (_, i) => {
                const d = i + 1
                const dow = new Date(year, month - 1, d).getDay()
                const isWeekend = dow === 0 || dow === 6
                const isFuture = isCurrentMonth && d > todayDay
                const entry = entryMap[cat.key]?.[d]
                const isSelected = selectedDay?.cat === cat.key && selectedDay?.day === d

                if (isWeekend || isFuture) {
                  return (
                    <div key={d} className="flex justify-center items-center h-[30px]">
                      <div className="w-2.5 h-2.5 rounded-full bg-gray-100 dark:bg-gray-700" />
                    </div>
                  )
                }

                // Empty weekday (no entry yet) — clickable to create
                if (!entry) {
                  return (
                    <div
                      key={d}
                      className={`flex justify-center items-center h-[30px] cursor-pointer group ${isSelected ? 'bg-sst-50 dark:bg-sst-900/20' : ''}`}
                      onClick={() => onSelect(cat.key, d)}
                    >
                      <div className="w-2.5 h-2.5 rounded-full bg-gray-200 dark:bg-gray-600 group-hover:bg-sst-300 dark:group-hover:bg-sst-500/50 transition-colors" />
                    </div>
                  )
                }

                const isToday = d === todayDay
                const color = STATUS_COLORS[entry.status]
                return (
                  <div
                    key={d}
                    className={`flex justify-center items-center h-[30px] cursor-pointer ${isSelected ? 'bg-sst-50 dark:bg-sst-900/20' : ''}`}
                    onClick={() => onSelect(cat.key, d)}
                  >
                    <div
                      className="w-3 h-3 rounded-full transition-transform hover:scale-[1.4]"
                      style={{
                        backgroundColor: color,
                        boxShadow: isToday ? `0 0 0 2px #fff, 0 0 0 3.5px ${color}` : undefined,
                      }}
                    />
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
