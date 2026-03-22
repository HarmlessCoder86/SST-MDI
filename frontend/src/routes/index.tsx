import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import AppLayout from '../components/layout/AppLayout'
import Login from '../pages/Login'
import Dashboard from '../pages/Dashboard'
import Board from '../pages/Board'
import ScopeBoard from '../pages/ScopeBoard'
import AdminIndex from '../pages/admin/AdminIndex'
import OrgManagement from '../pages/admin/OrgManagement'
import UserManagement from '../pages/admin/UserManagement'
import MetricManagement from '../pages/admin/MetricManagement'
import MetricLinkage from '../pages/admin/MetricLinkage'
import ChangeLog from '../pages/admin/ChangeLog'
import DataEntry from '../pages/DataEntry'

const ADMIN_ROLES = new Set(['admin', 'vp', 'director', 'superintendent'])

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()
  if (isLoading) return <div className="min-h-screen flex items-center justify-center text-sm text-gray-500">Loading...</div>
  if (!isAuthenticated) return <Navigate to="/login" replace />
  return <>{children}</>
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (!user || !ADMIN_ROLES.has(user.role)) return <Navigate to="/" replace />
  return <>{children}</>
}

function Placeholder({ title }: { title: string }) {
  return (
    <div className="flex items-center justify-center h-64 text-gray-400 text-sm">
      {title} — Coming soon
    </div>
  )
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
        <Route index element={<Board />} />
        <Route path="board/:scopeType/:scopeId" element={<ScopeBoard />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="lsw" element={<Placeholder title="Leader Standard Work" />} />
        <Route path="gemba" element={<Placeholder title="Gemba Walks" />} />
        <Route path="audits" element={<Placeholder title="Audits & Inspections" />} />
        <Route path="issues" element={<Placeholder title="Issues & Actions" />} />
        <Route path="data-entry" element={<DataEntry />} />
        <Route path="kpi" element={<Placeholder title="KPI Board" />} />
        <Route path="admin" element={<AdminRoute><AdminIndex /></AdminRoute>}>
          <Route index element={<OrgManagement />} />
          <Route path="users" element={<UserManagement />} />
          <Route path="metrics" element={<MetricManagement />} />
          <Route path="linkage" element={<MetricLinkage />} />
          <Route path="changelog" element={<ChangeLog />} />
        </Route>
      </Route>
    </Routes>
  )
}
