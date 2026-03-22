import { useMemo, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Settings } from 'lucide-react'
import { useOrgHierarchy } from '../hooks/useOrgHierarchy'
import { useKPIBoard } from '../hooks/useKPIBoard'
import { useBoardStore } from '../stores/boardStore'
import { usePermissions } from '../hooks/usePermissions'
import HierarchySelector from '../components/shared/HierarchySelector'
import SQDPGaugeRow from '../components/board/SQDPGaugeRow'
import DailyStatusGrid from '../components/board/DailyStatusGrid'
import ActionItemsTable from '../components/board/ActionItemsTable'
import DayDetailPanel from '../components/board/DayDetailPanel'
import SettingsPanel from '../components/board/SettingsPanel'
import MonthPicker from '../components/board/MonthPicker'
import type { OrgHierarchy, FacilityWithDepts } from '../types'

/** Walk hierarchy to find a facility containing the given scope */
function findFacilityForScope(
  hierarchy: OrgHierarchy[],
  scopeType: string | null,
  scopeId: string | null,
): { facility: FacilityWithDepts; orgId: string; orgName: string; regionId: string; regionName: string } | null {
  if (!scopeType || !scopeId) return null
  for (const org of hierarchy) {
    for (const region of org.regions) {
      for (const facility of region.facilities) {
        if (scopeType === 'facility' && facility.id === scopeId) {
          return { facility, orgId: org.id, orgName: org.name, regionId: region.id, regionName: region.name }
        }
        for (const dept of facility.departments) {
          if (scopeType === 'department' && dept.id === scopeId) {
            return { facility, orgId: org.id, orgName: org.name, regionId: region.id, regionName: region.name }
          }
          for (const cell of dept.cells) {
            if (scopeType === 'cell' && cell.id === scopeId) {
              return { facility, orgId: org.id, orgName: org.name, regionId: region.id, regionName: region.name }
            }
          }
        }
      }
    }
  }
  return null
}

/** Find dept/cell indices for a given scope within a facility */
function findIndices(
  facility: FacilityWithDepts,
  scopeType: string | null,
  scopeId: string | null,
): { deptIdx: number; cellIdx: number } {
  if (!scopeType || !scopeId) return { deptIdx: 0, cellIdx: 0 }
  for (let di = 0; di < facility.departments.length; di++) {
    const dept = facility.departments[di]
    if (scopeType === 'department' && dept.id === scopeId) {
      return { deptIdx: di, cellIdx: 0 }
    }
    for (let ci = 0; ci < dept.cells.length; ci++) {
      if (scopeType === 'cell' && dept.cells[ci].id === scopeId) {
        return { deptIdx: di, cellIdx: ci }
      }
    }
  }
  return { deptIdx: 0, cellIdx: 0 }
}

export default function Board() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { data: hierarchy, isLoading: hierLoading } = useOrgHierarchy()
  const { user, canAccessSettings } = usePermissions()
  const [showSettings, setShowSettings] = useState(false)
  const { selectedDeptIdx, selectedCellIdx, selectedDay, facilityId, setDept, setCell, setFacility, selectDay, clearSelection } = useBoardStore()

  // Redirect admin/VP/director to scope board on mount
  useEffect(() => {
    if (!hierarchy || !user || hierarchy.length === 0) return
    const role = user.role

    // If URL has facility param, don't redirect
    if (searchParams.get('facility')) return

    // If facilityId is already set in store, don't redirect
    if (facilityId) return

    if (role === 'admin' || role === 'vp') {
      // Redirect to company-wide view
      navigate(`/board/organization/${hierarchy[0].id}`, { replace: true })
      return
    }
    if (role === 'director' && user.scope_id) {
      navigate(`/board/region/${user.scope_id}`, { replace: true })
      return
    }
  }, [hierarchy, user, navigate, facilityId, searchParams])

  // Resolve the current facility from: URL param > store > user scope > first available
  const resolved = useMemo(() => {
    if (!hierarchy || hierarchy.length === 0) return null

    const paramFacility = searchParams.get('facility')

    // 1. Try URL param
    if (paramFacility) {
      for (const org of hierarchy) {
        for (const region of org.regions) {
          for (const facility of region.facilities) {
            if (facility.id === paramFacility) {
              return { facility, orgId: org.id, orgName: org.name, regionId: region.id, regionName: region.name }
            }
          }
        }
      }
    }

    // 2. Try store facilityId
    if (facilityId) {
      for (const org of hierarchy) {
        for (const region of org.regions) {
          for (const facility of region.facilities) {
            if (facility.id === facilityId) {
              return { facility, orgId: org.id, orgName: org.name, regionId: region.id, regionName: region.name }
            }
          }
        }
      }
    }

    // 3. Try user scope
    if (user) {
      const fromScope = findFacilityForScope(hierarchy, user.scope_type, user.scope_id)
      if (fromScope) return fromScope
    }

    // 4. Fall back to first facility
    const org = hierarchy[0]
    const region = org?.regions[0]
    const facility = region?.facilities[0]
    if (facility) {
      return { facility, orgId: org.id, orgName: org.name, regionId: region.id, regionName: region.name }
    }
    return null
  }, [hierarchy, facilityId, user, searchParams])

  // Set initial dept/cell indices from user scope on first load
  useEffect(() => {
    if (!resolved || !user) return
    const paramFacility = searchParams.get('facility')
    const paramDept = searchParams.get('dept')
    const paramCell = searchParams.get('cell')

    if (paramFacility) {
      // URL params take precedence
      setFacility(paramFacility)
      if (paramDept) setDept(parseInt(paramDept, 10))
      if (paramCell) setCell(parseInt(paramCell, 10))
      return
    }

    if (!facilityId && resolved.facility) {
      setFacility(resolved.facility.id)
      const indices = findIndices(resolved.facility, user.scope_type, user.scope_id)
      setDept(indices.deptIdx)
      setCell(indices.cellIdx)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved?.facility?.id, user?.scope_id])

  const departments = resolved?.facility?.departments ?? []
  const dept = departments[selectedDeptIdx]
  const cells = dept?.cells ?? []
  const cellId = cells[selectedCellIdx]?.id

  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const monthLabel = new Date(year, month - 1).toLocaleString('default', { month: 'long', year: 'numeric' })
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1
  const monthParam = isCurrentMonth ? undefined : `${year}-${String(month).padStart(2, '0')}`

  const handleMonthChange = (y: number, m: number) => {
    setYear(y)
    setMonth(m)
    clearSelection()
  }

  const { board, actions } = useKPIBoard(cellId, monthParam)

  const selectedCategory = useMemo(() => {
    if (!selectedDay || !board.data) return null
    return board.data.categories.find((c) => c.key === selectedDay.cat) ?? null
  }, [selectedDay, board.data])

  if (hierLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-gray-400">
        Loading organization data...
      </div>
    )
  }

  if (!resolved || departments.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-gray-400">
        No organization data found. Run seed script.
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full -m-6">
      <HierarchySelector
        hierarchy={hierarchy ?? []}
        departments={departments}
        selectedDeptIdx={selectedDeptIdx}
        selectedCellIdx={selectedCellIdx}
        onDeptChange={setDept}
        onCellChange={setCell}
        breadcrumb={{
          org: resolved.orgName, orgId: resolved.orgId,
          region: resolved.regionName, regionId: resolved.regionId,
          facility: resolved.facility.name, facilityId: resolved.facility.id,
        }}
      />

      <div className="flex-1 overflow-y-auto p-5">
        <div className="flex items-center justify-between mb-2">
          <MonthPicker year={year} month={month} onChange={handleMonthChange} />
          {canAccessSettings && (
            <button
              onClick={() => setShowSettings(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] text-gray-400 hover:text-sst-500 transition-colors rounded-md hover:bg-gray-50 dark:hover:bg-slate-800"
              title="Board settings"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings
            </button>
          )}
        </div>
        {board.isLoading ? (
          <div className="text-sm text-gray-400 text-center py-12">Loading board data...</div>
        ) : board.data ? (
          <>
            <SQDPGaugeRow categories={board.data.categories} monthLabel={monthLabel} />

            <DailyStatusGrid
              categories={board.data.categories}
              year={year}
              month={month}
              selectedDay={selectedDay}
              onSelect={selectDay}
            />

            {actions.data && actions.data.items.length > 0 && (
              <ActionItemsTable items={actions.data.items} onSelect={selectDay} />
            )}

            {selectedCategory && selectedDay && (
              <DayDetailPanel
                category={selectedCategory}
                day={selectedDay.day}
                year={year}
                month={month}
                cellId={cellId}
                onClose={clearSelection}
              />
            )}
          </>
        ) : (
          <div className="text-sm text-gray-400 text-center py-12">Select a cell to view KPI data.</div>
        )}
      </div>

      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
    </div>
  )
}
