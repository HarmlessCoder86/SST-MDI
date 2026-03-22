import { ChevronLeft, ChevronRight } from 'lucide-react'

interface Props {
  year: number
  month: number
  onChange: (year: number, month: number) => void
}

export default function MonthPicker({ year, month, onChange }: Props) {
  const now = new Date()
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1

  const label = new Date(year, month - 1).toLocaleString('default', { month: 'long', year: 'numeric' })

  const goBack = () => {
    if (month === 1) {
      onChange(year - 1, 12)
    } else {
      onChange(year, month - 1)
    }
  }

  const goForward = () => {
    if (isCurrentMonth) return
    if (month === 12) {
      onChange(year + 1, 1)
    } else {
      onChange(year, month + 1)
    }
  }

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={goBack}
        className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 transition-colors"
        title="Previous month"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <span className="text-sm font-medium text-gray-700 dark:text-gray-200 min-w-[140px] text-center">
        {label}
      </span>
      <button
        onClick={goForward}
        disabled={isCurrentMonth}
        className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        title={isCurrentMonth ? 'Current month' : 'Next month'}
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  )
}
