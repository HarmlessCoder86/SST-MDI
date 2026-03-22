import api from './client'
import type { TokenResponse, User } from '../types'

export const login = (username: string, password: string) =>
  api.post<TokenResponse>('/auth/login', { username, password }).then((r) => r.data)

export const getMe = () =>
  api.get<User>('/auth/me').then((r) => r.data)
