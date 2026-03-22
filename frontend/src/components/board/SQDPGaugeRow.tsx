import type { KPIBoardCategory } from '../../types'
import GaugeCard from './GaugeCard'

interface Props {
  categories: KPIBoardCategory[]
  monthLabel: string
}

export default function SQDPGaugeRow({ categories, monthLabel }: Props) {
  return (
    <div className="mb-6">
      <div className="text-[13px] font-medium text-gray-900 dark:text-gray-100 mb-3.5 flex items-center gap-2">
        <svg className="w-4 h-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
        </svg>
        Process performance — {monthLabel}
      </div>
      <div className="grid grid-cols-4 gap-3">
        {categories.map((cat) => (
          <GaugeCard key={cat.key} category={cat} />
        ))}
      </div>
    </div>
  )
}
