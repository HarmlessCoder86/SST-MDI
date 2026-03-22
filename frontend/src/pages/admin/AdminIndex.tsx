import { Link, Outlet, useLocation } from 'react-router-dom'
import { Building2, Users, Settings, Activity, ScrollText, GitBranch } from 'lucide-react'

const tabs = [
  { to: '/admin', icon: Building2, label: 'Organization', exact: true },
  { to: '/admin/users', icon: Users, label: 'Users' },
  { to: '/admin/metrics', icon: Activity, label: 'Metrics' },
  { to: '/admin/linkage', icon: GitBranch, label: 'Metric Linkage' },
  { to: '/admin/changelog', icon: ScrollText, label: 'Change Log' },
]

export default function AdminIndex() {
  const { pathname } = useLocation()

  return (
    <div>
      <div className="flex items-center gap-2 mb-6">
        <Settings className="w-5 h-5 text-gray-400" />
        <h1 className="text-lg font-semibold text-gray-900">Administration</h1>
      </div>

      <div className="flex gap-1 border-b border-gray-200 mb-6">
        {tabs.map(({ to, icon: Icon, label, exact }) => {
          const active = exact ? pathname === to : pathname.startsWith(to)
          return (
            <Link
              key={to}
              to={to}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
                active ? 'border-sst-500 text-sst-600' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </Link>
          )
        })}
      </div>

      <Outlet />
    </div>
  )
}
