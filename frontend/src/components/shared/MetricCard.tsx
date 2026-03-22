interface Props {
  label: string
  value: string
  statusColor?: string
  statusLabel?: string
}

export default function MetricCard({ label, value, statusColor, statusLabel }: Props) {
  return (
    <div className="bg-gray-50 dark:bg-slate-800 rounded-lg p-3">
      <div className="text-[10px] text-gray-400 dark:text-gray-500 mb-1">{label}</div>
      {statusColor ? (
        <div className="text-sm font-medium flex items-center gap-1.5" style={{ color: statusColor }}>
          <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: statusColor }} />
          {statusLabel}
        </div>
      ) : (
        <div className="text-xl font-semibold text-gray-900 dark:text-gray-100">{value}</div>
      )}
    </div>
  )
}
