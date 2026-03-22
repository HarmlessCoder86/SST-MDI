import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'

export default function AppLayout() {
  return (
    <div className="min-h-screen bg-white dark:bg-slate-900 flex">
      <Sidebar />
      <div className="flex-1 ml-[52px] flex flex-col min-h-screen overflow-hidden">
        <main className="flex-1 flex flex-col overflow-hidden p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
