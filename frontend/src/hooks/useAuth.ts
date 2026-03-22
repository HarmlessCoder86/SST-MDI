import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '../stores/authStore'
import { getMe } from '../api/auth'

export function useAuth() {
  const { user, isAuthenticated, setUser, logout } = useAuthStore()

  const { data, isLoading, error } = useQuery({
    queryKey: ['me'],
    queryFn: getMe,
    enabled: isAuthenticated && !user,
    retry: false,
  })

  useEffect(() => {
    if (data) setUser(data)
    if (error) logout()
  }, [data, error, setUser, logout])

  return { user: user ?? data ?? null, isLoading, isAuthenticated, logout }
}
