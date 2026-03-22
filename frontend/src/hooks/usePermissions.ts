import { useAuthStore } from '../stores/authStore'
import type { UserRole } from '../types'

export function usePermissions() {
  const user = useAuthStore((s) => s.user)

  const hasRole = (...roles: UserRole[]) => user ? roles.includes(user.role) : false
  const isAdmin = user?.role === 'admin'
  const isVP = user?.role === 'vp'
  const isDirector = user?.role === 'director'
  const isSuperintendent = user?.role === 'superintendent'
  const isManager = user?.role === 'manager'
  const isSupervisor = user?.role === 'supervisor'
  const isOperator = user?.role === 'operator'
  const canAccessAdmin = isAdmin || isVP || isDirector || isSuperintendent
  const canEnterData = !!user
  const canEnterDeptData = hasRole('supervisor', 'manager', 'superintendent', 'director', 'vp', 'admin')
  const canAccessSettings = hasRole('admin', 'vp', 'director', 'superintendent')

  return { hasRole, isAdmin, isVP, isDirector, isSuperintendent, isManager, isSupervisor, isOperator, canAccessAdmin, canEnterData, canEnterDeptData, canAccessSettings, user }
}
