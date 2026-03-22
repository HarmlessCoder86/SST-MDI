import { useState, useRef, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import type { DepartmentWithCells, OrgHierarchy } from '../../types'
import { useBoardStore } from '../../stores/boardStore'

interface DropdownItem {
  id: string
  name: string
  link?: string
  facilityId?: string
}

function BreadcrumbDropdown({
  label,
  items,
  currentId,
  onFacilitySelect,
}: {
  label: string
  items: DropdownItem[]
  currentId: string
  onFacilitySelect?: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  if (items.length <= 1) {
    const item = items.find((i) => i.id === currentId)
    return item?.link ? (
      <Link to={item.link} className="hover:text-sst-500 transition-colors">{label}</Link>
    ) : (
      <span>{label}</span>
    )
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-0.5 hover:text-sst-500 transition-colors"
      >
        {label}
        <ChevronDown className="w-3 h-3 opacity-50" />
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1 bg-white dark:bg-slate-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg py-1 z-50 min-w-[160px]">
          {items.map((item) => (
            <button
              key={item.id}
              className={`w-full text-left px-3 py-1.5 text-[11px] transition-colors ${
                item.id === currentId
                  ? 'text-sst-600 dark:text-sst-400 font-medium bg-sst-50 dark:bg-sst-900/20'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-slate-700'
              }`}
              onClick={() => {
                setOpen(false)
                if (item.facilityId && onFacilitySelect) {
                  onFacilitySelect(item.facilityId)
                } else if (item.link) {
                  navigate(item.link)
                }
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

interface Props {
  hierarchy: OrgHierarchy[]
  departments: DepartmentWithCells[]
  selectedDeptIdx: number
  selectedCellIdx: number
  onDeptChange: (idx: number) => void
  onCellChange: (idx: number) => void
  breadcrumb: {
    org: string; orgId: string
    region: string; regionId: string
    facility: string; facilityId: string
  }
}

export default function HierarchySelector({
  hierarchy, departments, selectedDeptIdx, selectedCellIdx,
  onDeptChange, onCellChange, breadcrumb,
}: Props) {
  const dept = departments[selectedDeptIdx]
  const cells = dept?.cells ?? []
  const setFacility = useBoardStore((s) => s.setFacility)

  // Build dropdown items for each breadcrumb level
  const orgItems: DropdownItem[] = hierarchy.map((o) => ({
    id: o.id, name: o.name, link: `/board/organization/${o.id}`,
  }))

  const currentOrg = hierarchy.find((o) => o.id === breadcrumb.orgId)
  const regionItems: DropdownItem[] = (currentOrg?.regions ?? []).map((r) => ({
    id: r.id, name: r.name, link: `/board/region/${r.id}`,
  }))

  const currentRegion = currentOrg?.regions.find((r) => r.id === breadcrumb.regionId)
  const facilityItems: DropdownItem[] = (currentRegion?.facilities ?? []).map((f) => ({
    id: f.id, name: f.name, facilityId: f.id,
  }))

  return (
    <>
      {/* Top bar with breadcrumb and dept tabs */}
      <div className="px-5 py-2.5 border-b border-gray-200 dark:border-gray-700/50 flex items-center justify-between flex-wrap gap-2">
        <div className="text-[11px] text-gray-400 dark:text-gray-500 flex items-center gap-1.5">
          <BreadcrumbDropdown
            label={breadcrumb.org}
            items={orgItems}
            currentId={breadcrumb.orgId}
          />
          <span className="opacity-30">/</span>
          <BreadcrumbDropdown
            label={breadcrumb.region}
            items={regionItems}
            currentId={breadcrumb.regionId}
          />
          <span className="opacity-30">/</span>
          <BreadcrumbDropdown
            label={breadcrumb.facility}
            items={facilityItems}
            currentId={breadcrumb.facilityId}
            onFacilitySelect={setFacility}
          />
          <span className="opacity-30">/</span>
          <Link
            to={`/board/department/${dept?.id}`}
            className="text-gray-500 dark:text-gray-400 font-medium hover:text-sst-500 transition-colors"
          >
            {dept?.name}
          </Link>
          <span className="opacity-30">/</span>
          <span className="text-gray-700 dark:text-gray-200 font-medium">{cells[selectedCellIdx]?.name}</span>
        </div>
        <div className="flex gap-1">
          {departments.map((d, i) => (
            <button
              key={d.id}
              onClick={() => onDeptChange(i)}
              className={`px-3.5 py-1.5 text-[11px] rounded-md border transition-colors ${
                i === selectedDeptIdx
                  ? 'border-gray-300 dark:border-gray-600 bg-gray-100 dark:bg-slate-700 text-gray-900 dark:text-gray-100 font-medium'
                  : 'border-transparent text-gray-400 dark:text-gray-500 hover:text-gray-600 hover:border-gray-200'
              }`}
            >
              {d.name}
            </button>
          ))}
        </div>
      </div>

      {/* Cell sub-tabs */}
      <div className="px-5 border-b border-gray-200 dark:border-gray-700/50 flex gap-0">
        {cells.map((c, i) => (
          <button
            key={c.id}
            onClick={() => onCellChange(i)}
            className={`px-4 py-2 text-xs border-b-2 -mb-px transition-colors ${
              i === selectedCellIdx
                ? 'border-emerald-600 text-gray-900 dark:text-gray-100 font-medium'
                : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>
    </>
  )
}
