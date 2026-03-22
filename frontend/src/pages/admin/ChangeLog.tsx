import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getChangelog } from '../../api/changelog'
import type { ChangeLogEntry } from '../../types'

const ACTION_COLORS: Record<string, string> = {
  created: 'bg-green-100 text-green-700',
  updated: 'bg-blue-100 text-blue-700',
  archived: 'bg-amber-100 text-amber-700',
  restored: 'bg-teal-100 text-teal-700',
  deleted: 'bg-red-100 text-red-700',
}

const ENTITY_TYPES = ['', 'user', 'organization', 'region', 'facility', 'department', 'cell', 'metric', 'kpi_entry']
const ACTIONS = ['', 'created', 'updated', 'archived', 'restored', 'deleted']

export default function ChangeLog() {
  const [entityType, setEntityType] = useState('')
  const [action, setAction] = useState('')
  const [offset, setOffset] = useState(0)
  const limit = 50

  const { data, isLoading } = useQuery({
    queryKey: ['changelog', entityType, action, offset],
    queryFn: () => getChangelog({
      entity_type: entityType || undefined,
      action: action || undefined,
      limit,
      offset,
    }),
  })

  const [expandedId, setExpandedId] = useState<string | null>(null)

  const formatTime = (ts: string) => {
    const d = new Date(ts)
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
      ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  }

  const renderDetails = (entry: ChangeLogEntry) => {
    if (!entry.details || Object.keys(entry.details).length === 0) return null
    return (
      <div className="mt-2 bg-gray-50 rounded-md p-3 text-xs space-y-1">
        {Object.entries(entry.details).map(([key, val]) => {
          if (typeof val === 'object' && val !== null && 'old' in val && 'new' in val) {
            const v = val as { old: string | null; new: string | null }
            return (
              <div key={key} className="flex gap-2">
                <span className="font-medium text-gray-600 w-24">{key}:</span>
                <span className="text-red-500 line-through">{v.old ?? '—'}</span>
                <span className="text-gray-400">&rarr;</span>
                <span className="text-green-600">{v.new ?? '—'}</span>
              </div>
            )
          }
          return (
            <div key={key} className="flex gap-2">
              <span className="font-medium text-gray-600 w-24">{key}:</span>
              <span className="text-gray-700">{String(val)}</span>
            </div>
          )
        })}
      </div>
    )
  }

  const selectCls = "px-2.5 py-1.5 border border-gray-300 rounded-md text-xs focus:ring-2 focus:ring-sst-500 outline-none bg-white"

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Change Log</h2>
        <div className="flex gap-2">
          <select value={entityType} onChange={(e) => { setEntityType(e.target.value); setOffset(0) }} className={selectCls}>
            <option value="">All entities</option>
            {ENTITY_TYPES.filter(Boolean).map((t) => (
              <option key={t} value={t}>{t.replace('_', ' ')}</option>
            ))}
          </select>
          <select value={action} onChange={(e) => { setAction(e.target.value); setOffset(0) }} className={selectCls}>
            <option value="">All actions</option>
            {ACTIONS.filter(Boolean).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="text-sm text-gray-400 text-center py-12">Loading changelog...</div>
      ) : !data || data.items.length === 0 ? (
        <div className="text-sm text-gray-400 text-center py-12">No changelog entries found.</div>
      ) : (
        <>
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left">
                <tr>
                  <th className="px-4 py-3 font-medium text-gray-500">Time</th>
                  <th className="px-4 py-3 font-medium text-gray-500">User</th>
                  <th className="px-4 py-3 font-medium text-gray-500">Action</th>
                  <th className="px-4 py-3 font-medium text-gray-500">Entity Type</th>
                  <th className="px-4 py-3 font-medium text-gray-500">Entity Name</th>
                  <th className="px-4 py-3 font-medium text-gray-500 w-20">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.items.map((entry) => (
                  <tr key={entry.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{formatTime(entry.timestamp)}</td>
                    <td className="px-4 py-3 text-gray-700">{entry.user_name}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${ACTION_COLORS[entry.action] || 'bg-gray-100 text-gray-700'}`}>
                        {entry.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{entry.entity_type.replace('_', ' ')}</td>
                    <td className="px-4 py-3 text-gray-700">{entry.entity_name}</td>
                    <td className="px-4 py-3">
                      {entry.details && Object.keys(entry.details).length > 0 && (
                        <button
                          onClick={() => setExpandedId(expandedId === entry.id ? null : entry.id)}
                          className="text-xs text-sst-500 hover:text-sst-600"
                        >
                          {expandedId === entry.id ? 'hide' : 'view'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Expanded details */}
          {expandedId && data.items.find((e) => e.id === expandedId) && (
            <div className="mt-2 px-4">
              {renderDetails(data.items.find((e) => e.id === expandedId)!)}
            </div>
          )}

          {/* Pagination */}
          <div className="flex items-center justify-between mt-4">
            <span className="text-xs text-gray-500">{data.total} total entries</span>
            <div className="flex gap-2">
              <button
                onClick={() => setOffset(Math.max(0, offset - limit))}
                disabled={offset === 0}
                className="px-3 py-1.5 text-xs border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                onClick={() => setOffset(offset + limit)}
                disabled={offset + limit >= data.total}
                className="px-3 py-1.5 text-xs border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
