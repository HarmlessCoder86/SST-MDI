import { Bell, LogOut, User as UserIcon } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'

export default function TopBar() {
  const { user, logout } = useAuth()

  return (
    <header className="h-14 bg-white border-b border-gray-200 flex items-center justify-between px-6">
      <div className="text-sm text-gray-500">
        Simpson Strong-Tie DMS
      </div>

      <div className="flex items-center gap-4">
        <button className="relative p-2 text-gray-400 hover:text-gray-600 transition-colors">
          <Bell className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-sm">
          <div className="w-8 h-8 rounded-full bg-sst-500 flex items-center justify-center text-white text-xs font-medium">
            {user?.first_name?.[0]}{user?.last_name?.[0]}
          </div>
          <div className="hidden sm:block">
            <div className="font-medium text-gray-700">{user?.first_name} {user?.last_name}</div>
            <div className="text-xs text-gray-400 capitalize">{user?.role?.replace('_', ' ')}</div>
          </div>
        </div>

        <button onClick={logout} className="p-2 text-gray-400 hover:text-red-500 transition-colors" title="Logout">
          <LogOut className="w-5 h-5" />
        </button>
      </div>
    </header>
  )
}
