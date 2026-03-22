import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard, ClipboardCheck, Footprints, FileSearch, AlertTriangle,
  Calendar, Settings, Building2, LogOut, ClipboardEdit,
} from 'lucide-react'
import { usePermissions } from '../../hooks/usePermissions'
import { useOrgHierarchy } from '../../hooks/useOrgHierarchy'
import { useAuthStore } from '../../stores/authStore'

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Board' },
  { to: '/data-entry', icon: ClipboardEdit, label: 'Data Entry' },
  { to: '/audits', icon: ClipboardCheck, label: 'Audits' },
  { to: '/issues', icon: AlertTriangle, label: 'Actions' },
  { to: '/gemba', icon: Footprints, label: 'Gemba' },
  { to: '/lsw', icon: Calendar, label: 'LSW' },
]

export default function Sidebar() {
  const { canAccessAdmin, hasRole } = usePermissions()
  const { data: hierarchy } = useOrgHierarchy()
  const logout = useAuthStore((s) => s.logout)

  const showCompany = hasRole('admin', 'vp', 'director')
  const orgId = hierarchy?.[0]?.id

  return (
    <aside className="fixed top-0 left-0 h-full w-[52px] bg-slate-900 flex flex-col items-center py-3 gap-1 z-30 border-r border-white/[0.06]">
      {/* Logo */}
      <div className="w-8 h-8 rounded-lg bg-sst-500 flex items-center justify-center mb-4 text-white font-bold text-xs">
        S
      </div>

      {/* Company-wide link */}
      {showCompany && orgId && (
        <NavLink
          to={`/board/organization/${orgId}`}
          title="Company"
          className={({ isActive }) =>
            `w-10 h-10 rounded-lg flex items-center justify-center transition-all ${
              isActive
                ? 'text-sst-400 bg-sst-500/10'
                : 'text-white/[0.35] hover:text-sst-300 hover:bg-white/[0.06]'
            }`
          }
        >
          <Building2 className="w-5 h-5" />
        </NavLink>
      )}

      {/* Nav items */}
      <nav className="flex flex-col gap-1 flex-1">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            title={label}
            className={({ isActive }) =>
              `w-10 h-10 rounded-lg flex items-center justify-center transition-all ${
                isActive
                  ? 'text-sst-400 bg-sst-500/10'
                  : 'text-white/[0.35] hover:text-sst-300 hover:bg-white/[0.06]'
              }`
            }
          >
            <Icon className="w-5 h-5" />
          </NavLink>
        ))}
      </nav>

      {/* Admin */}
      {canAccessAdmin && (
        <NavLink
          to="/admin"
          title="Admin"
          className={({ isActive }) =>
            `w-10 h-10 rounded-lg flex items-center justify-center transition-all ${
              isActive
                ? 'text-sst-400 bg-sst-500/10'
                : 'text-white/[0.35] hover:text-sst-300 hover:bg-white/[0.06]'
            }`
          }
        >
          <Settings className="w-5 h-5" />
        </NavLink>
      )}

      {/* Logout */}
      <button
        onClick={logout}
        title="Log out"
        className="w-10 h-10 rounded-lg flex items-center justify-center transition-all text-white/[0.35] hover:text-red-400 hover:bg-white/[0.06]"
      >
        <LogOut className="w-5 h-5" />
      </button>
    </aside>
  )
}
