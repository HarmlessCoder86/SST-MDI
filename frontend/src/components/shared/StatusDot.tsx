const STATUS_COLORS = {
  green: '#22c55e',
  red: '#ef4444',
}

interface Props {
  status: 'green' | 'red'
  isToday?: boolean
  selected?: boolean
  onClick?: () => void
}

export default function StatusDot({ status, isToday, selected, onClick }: Props) {
  const color = STATUS_COLORS[status]
  return (
    <div
      className={`flex justify-center items-center h-[30px] cursor-pointer ${selected ? 'bg-sst-50 dark:bg-sst-900/20' : ''}`}
      onClick={onClick}
    >
      <div
        className="w-3 h-3 rounded-full transition-transform hover:scale-[1.4]"
        style={{
          backgroundColor: color,
          boxShadow: isToday ? `0 0 0 2px var(--bg, #fff), 0 0 0 3.5px ${color}` : undefined,
        }}
      />
    </div>
  )
}
