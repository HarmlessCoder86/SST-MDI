import { useMemo, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { Settings } from 'lucide-react'
import { useOrgHierarchy } from '../hooks/useOrgHierarchy'
import { useScopeBoard } from '../hooks/useScopeBoard'
import SQDPGaugeRow from '../components/board/SQDPGaugeRow'
import DailyStatusGrid from '../components/board/DailyStatusGrid'
import ActionItemsTable from '../components/board/ActionItemsTable'
import DayDetailPanel from '../components/board/DayDetailPanel'
import DeptEntryPanel from '../components/board/DeptEntryPanel'
import ScopeDetailPanel from '../components/board/ScopeDetailPanel'
import SettingsPanel from '../components/board/SettingsPanel'
import MonthPicker from '../components/board/MonthPicker'
import { usePermissions } from '../hooks/usePermissions'
import type { OrgHierarchy, ScopeChildInfo } from '../types'

const SCOPE_LABELS: Record<string, string> = {
  organization: 'Organization',
  region: 'Region',
  facility: 'Facility',
  department: 'Department',
  cell: 'Cell',
}

interface BreadcrumbItem {
  label: string
  scopeType: string
  scopeId: string
}

function buildBreadcrumb(hierarchy: OrgHierarchy[], scopeType: string, scopeId: string): BreadcrumbItem[] {
  const crumbs: BreadcrumbItem[] = []
  for (const org of hierarchy) {
    if (scopeType === 'organization' && org.id === scopeId) {
      crumbs.push({ label: org.name, scopeType: 'organization', scopeId: org.id })
      return crumbs
    }
    for (const region of org.regions) {
      if (scopeType === 'region' && region.id === scopeId) {
        crumbs.push({ label: org.name, scopeType: 'organization', scopeId: org.id })
        crumbs.push({ label: region.name, scopeType: 'region', scopeId: region.id })
        return crumbs
      }
      for (const facility of region.facilities) {
        if (scopeType === 'facility' && facility.id === scopeId) {
          crumbs.push({ label: org.name, scopeType: 'organization', scopeId: org.id })
          crumbs.push({ label: region.name, scopeType: 'region', scopeId: region.id })
          crumbs.push({ label: facility.name, scopeType: 'facility', scopeId: facility.id })
          return crumbs
        }
        for (const dept of facility.departments) {
          if (scopeType === 'department' && dept.id === scopeId) {
            crumbs.push({ label: org.name, scopeType: 'organization', scopeId: org.id })
            crumbs.push({ label: region.name, scopeType: 'region', scopeId: region.id })
            crumbs.push({ label: facility.name, scopeType: 'facility', scopeId: facility.id })
            crumbs.push({ label: dept.name, scopeType: 'department', scopeId: dept.id })
            return crumbs
          }
        }
      }
    }
  }
  return crumbs
}

export default function ScopeBoard() {
  const { scopeType, scopeId } = useParams<{ scopeType: string; scopeId: string }>()
  const navigate = useNavigate()
  const { data: hierarchy } = useOrgHierarchy()
  const { canEnterDeptData, canAccessSettings } = usePermissions()

  const [selectedDay, setSelectedDay] = useState<{ cat: string; day: number } | null>(null)
  const [showSettings, setShowSettings] = useState(false)

  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const monthLabel = new Date(year, month - 1).toLocaleString('default', { month: 'long', year: 'numeric' })
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1
  const monthParam = isCurrentMonth ? undefined : `${year}-${String(month).padStart(2, '0')}`

  const handleMonthChange = (y: number, m: number) => {
    setYear(y)
    setMonth(m)
    setSelectedDay(null)
  }

  const { board, actions } = useScopeBoard(scopeType, scopeId, monthParam)

  const breadcrumb = useMemo(() => {
    if (!hierarchy || !scopeType || !scopeId) return []
    return buildBreadcrumb(hierarchy, scopeType, scopeId)
  }, [hierarchy, scopeType, scopeId])

  const selectedCategory = useMemo(() => {
    if (!selectedDay || !board.data) return null
    return board.data.categories.find((c) => c.key === selectedDay.cat) ?? null
  }, [selectedDay, board.data])

  const handleChildClick = (child: ScopeChildInfo) => {
    setSelectedDay(null)
    if (child.scope_type === 'cell') {
      // Find which facility/dept/cell indices this cell belongs to
      if (hierarchy) {
        for (const org of hierarchy) {
          for (const region of org.regions) {
            for (const facility of region.facilities) {
              for (let di = 0; di < facility.departments.length; di++) {
                const dept = facility.departments[di]
                for (let ci = 0; ci < dept.cells.length; ci++) {
                  if (dept.cells[ci].id === child.id) {
                    navigate(`/?facility=${facility.id}&dept=${di}&cell=${ci}`)
                    return
                  }
                }
              }
            }
          }
        }
      }
      navigate('/')
    } else {
      navigate(`/board/${child.scope_type}/${child.id}`)
    }
  }

  if (!scopeType || !scopeId) {
    return <div className="text-sm text-gray-400 text-center py-12">Invalid scope.</div>
  }

  return (
    <div className="flex flex-col h-full -m-6">
      {/* Breadcrumb bar */}
      <div className="px-5 py-2.5 border-b border-gray-200 dark:border-gray-700/50 flex items-center justify-between flex-wrap gap-2">
        <div className="text-[11px] text-gray-400 dark:text-gray-500 flex items-center gap-1.5">
          {breadcrumb.map((crumb, i) => {
            const isLast = i === breadcrumb.length - 1
            return (
              <span key={crumb.scopeId} className="flex items-center gap-1.5">
                {i > 0 && <span className="opacity-30">/</span>}
                {isLast ? (
                  <span className="text-gray-700 dark:text-gray-200 font-medium">{crumb.label}</span>
                ) : (
                  <Link
                    to={`/board/${crumb.scopeType}/${crumb.scopeId}`}
                    className="hover:text-sst-500 transition-colors"
                  >
                    {crumb.label}
                  </Link>
                )}
              </span>
            )
          })}
        </div>
        <div className="flex items-center gap-2">
          <div className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider font-medium">
            {SCOPE_LABELS[scopeType]} rollup
          </div>
          {canAccessSettings && (
            <button
              onClick={() => setShowSettings(true)}
              className="text-gray-400 hover:text-sst-500 transition-colors"
              title="Board settings"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Child entity tabs */}
      {board.data && board.data.children.length > 0 && (
        <div className="px-5 border-b border-gray-200 dark:border-gray-700/50 flex gap-0 overflow-x-auto">
          {board.data.children.map((child) => (
            <button
              key={child.id}
              onClick={() => handleChildClick(child)}
              className="px-4 py-2 text-xs border-b-2 -mb-px transition-colors border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:border-gray-300 whitespace-nowrap"
            >
              {child.name}
            </button>
          ))}
        </div>
      )}

      {/* Board content */}
      <div className="flex-1 overflow-y-auto p-5">
        <div className="flex items-center justify-between mb-2">
          <MonthPicker year={year} month={month} onChange={handleMonthChange} />
        </div>
        {board.isLoading ? (
          <div className="text-sm text-gray-400 text-center py-12">Loading rollup data...</div>
        ) : board.data ? (
          board.data.categories.length === 0 ? (
            <div className="text-sm text-gray-400 text-center py-12">
              No KPI data available for this {scopeType}. Add entries at the cell level first.
            </div>
          ) : (
            <>
              <SQDPGaugeRow categories={board.data.categories} monthLabel={monthLabel} />

              <DailyStatusGrid
                categories={board.data.categories}
                year={year}
                month={month}
                selectedDay={selectedDay}
                onSelect={(cat: string, day: number) => setSelectedDay({ cat, day })}
              />

              {actions.data && actions.data.items.length > 0 && (
                <ActionItemsTable
                  items={actions.data.items}
                  onSelect={(cat: string, day: number) => setSelectedDay({ cat, day })}
                />
              )}

              {selectedCategory && selectedDay && (
                scopeType === 'department' && canEnterDeptData && board.data ? (
                  <DeptEntryPanel
                    category={selectedCategory}
                    day={selectedDay.day}
                    year={year}
                    month={month}
                    children={board.data.children}
                    onClose={() => setSelectedDay(null)}
                  />
                ) : (
                  <ScopeDetailPanel
                    category={selectedCategory}
                    day={selectedDay.day}
                    year={year}
                    month={month}
                    scopeType={scopeType!}
                    scopeId={scopeId!}
                    onClose={() => setSelectedDay(null)}
                  />
                )
              )}
            </>
          )
        ) : (
          <div className="text-sm text-gray-400 text-center py-12">
            Failed to load board data.
          </div>
        )}
      </div>

      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
    </div>
  )
}
