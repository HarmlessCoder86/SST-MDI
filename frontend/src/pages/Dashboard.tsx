import { useAuth } from '../hooks/useAuth'
import { ClipboardCheck, Footprints, FileSearch, AlertTriangle, BarChart3 } from 'lucide-react'
import { Link } from 'react-router-dom'

const cards = [
  { to: '/lsw', icon: ClipboardCheck, label: 'Leader Standard Work', desc: 'Manage daily routines and schedules', color: 'bg-sst-50 text-sst-600' },
  { to: '/gemba', icon: Footprints, label: 'Gemba Walks', desc: 'Execute floor walks with checklists', color: 'bg-green-50 text-green-600' },
  { to: '/audits', icon: FileSearch, label: 'Audits & Inspections', desc: 'Run scheduled audits and track findings', color: 'bg-purple-50 text-purple-600' },
  { to: '/issues', icon: AlertTriangle, label: 'Issues & Actions', desc: 'Track problems and corrective actions', color: 'bg-amber-50 text-amber-600' },
  { to: '/kpi', icon: BarChart3, label: 'KPI Board', desc: 'Daily KPI entry and rollup dashboards', color: 'bg-red-50 text-red-600' },
]

export default function Dashboard() {
  const { user } = useAuth()

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">
          Welcome back, {user?.first_name}
        </h1>
        <p className="text-sm text-gray-500 mt-1">Here's your daily management overview.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map(({ to, icon: Icon, label, desc, color }) => (
          <Link
            key={to}
            to={to}
            className="bg-white rounded-lg border border-gray-200 p-5 hover:shadow-md transition-shadow"
          >
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-3 ${color}`}>
              <Icon className="w-5 h-5" />
            </div>
            <h3 className="font-medium text-gray-900 text-sm">{label}</h3>
            <p className="text-xs text-gray-500 mt-1">{desc}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
