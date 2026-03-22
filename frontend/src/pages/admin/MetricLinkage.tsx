import { useState, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  GitBranch, ChevronRight, ChevronDown, Building2, MapPin, Factory, Layers, Box,
  ArrowRight, X, AlertCircle, Loader2,
} from 'lucide-react'
import { getLinkageMap, createRollupOverride, deleteRollupOverride } from '../../api/metrics'
import type { LinkageMapNode, RollupOverrideCreate } from '../../api/metrics'

const SCOPE_ICONS: Record<string, typeof Building2> = {
  organization: Building2,
  region: MapPin,
  facility: Factory,
  department: Layers,
  cell: Box,
}

const SCOPE_COLORS: Record<string, string> = {
  organization: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  region: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  facility: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  department: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
  cell: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
}

const LEVEL_ORDER: Record<string, number> = {
  cell: 0, department: 1, facility: 2, region: 3, organization: 4,
}

interface DragState {
  node: LinkageMapNode
}

function TreeNode({
  node,
  depth,
  dragState,
  onDragStart,
  onDrop,
  onRemoveOverride,
  expandedIds,
  toggleExpand,
}: {
  node: LinkageMapNode
  depth: number
  dragState: DragState | null
  onDragStart: (node: LinkageMapNode) => void
  onDrop: (target: LinkageMapNode) => void
  onRemoveOverride: (overrideId: string) => void
  expandedIds: Set<string>
  toggleExpand: (id: string) => void
}) {
  const Icon = SCOPE_ICONS[node.scope_type] || Box
  const colorClass = SCOPE_COLORS[node.scope_type] || SCOPE_COLORS.cell
  const hasChildren = node.children.length > 0
  const isExpanded = expandedIds.has(node.id)
  const canDrag = node.scope_type !== 'organization'
  const isDragging = dragState?.node.id === node.id

  // Valid drop target: must be higher level than dragged node
  const isValidDropTarget = dragState
    && dragState.node.id !== node.id
    && LEVEL_ORDER[node.scope_type] > LEVEL_ORDER[dragState.node.scope_type]

  const [dragOver, setDragOver] = useState(false)

  const handleDragOver = useCallback((e: React.DragEvent) => {
    if (!isValidDropTarget) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'link'
    setDragOver(true)
  }, [isValidDropTarget])

  const handleDragLeave = useCallback(() => {
    setDragOver(false)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (isValidDropTarget) {
      onDrop(node)
    }
  }, [isValidDropTarget, node, onDrop])

  return (
    <div>
      <div
        className={`flex items-center gap-2 py-1.5 px-2 rounded-lg transition-all group ${
          isDragging ? 'opacity-40' : ''
        } ${dragOver && isValidDropTarget ? 'bg-sst-500/10 ring-2 ring-sst-500/40' : 'hover:bg-gray-50 dark:hover:bg-slate-800/50'
        }`}
        style={{ paddingLeft: `${depth * 24 + 8}px` }}
        draggable={canDrag}
        onDragStart={(e) => {
          if (!canDrag) return
          e.dataTransfer.effectAllowed = 'link'
          onDragStart(node)
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Expand/collapse */}
        {hasChildren ? (
          <button
            onClick={() => toggleExpand(node.id)}
            className="w-4 h-4 flex items-center justify-center text-gray-400 hover:text-gray-600"
          >
            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
        ) : (
          <span className="w-4" />
        )}

        {/* Icon + name */}
        <Icon className={`w-4 h-4 flex-shrink-0 ${canDrag ? 'cursor-grab active:cursor-grabbing' : ''}`} />
        <span className="text-sm font-medium text-gray-800 dark:text-gray-200">{node.name}</span>

        {/* Scope badge */}
        <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium uppercase tracking-wider ${colorClass}`}>
          {node.scope_type}
        </span>

        {/* Override indicator — this node overrides to somewhere else */}
        {node.override_to && (
          <span className="flex items-center gap-1 text-[10px] text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-900/20 px-2 py-0.5 rounded-full">
            <ArrowRight className="w-3 h-3" />
            rolls up to <strong>{node.override_to.target_name}</strong>
            <button
              onClick={(e) => { e.stopPropagation(); onRemoveOverride(node.override_to!.id) }}
              className="ml-1 hover:text-red-500 transition-colors"
              title="Remove override"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        )}

        {/* Overridden-from indicators — other nodes override into this one */}
        {node.overridden_from.length > 0 && (
          <span className="flex items-center gap-1 text-[10px] text-sst-600 dark:text-sst-400 bg-sst-50 dark:bg-sst-900/20 px-2 py-0.5 rounded-full">
            <GitBranch className="w-3 h-3" />
            +{node.overridden_from.length} linked
          </span>
        )}
      </div>

      {/* Children */}
      {isExpanded && hasChildren && (
        <div>
          {node.children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              dragState={dragState}
              onDragStart={onDragStart}
              onDrop={onDrop}
              onRemoveOverride={onRemoveOverride}
              expandedIds={expandedIds}
              toggleExpand={toggleExpand}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export default function MetricLinkage() {
  const queryClient = useQueryClient()
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)

  const { data: tree, isLoading } = useQuery({
    queryKey: ['linkage-map'],
    queryFn: getLinkageMap,
  })

  const createMutation = useMutation({
    mutationFn: (data: RollupOverrideCreate) => createRollupOverride(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['linkage-map'] })
      queryClient.invalidateQueries({ queryKey: ['rollup-overrides'] })
      setError(null)
    },
    onError: (err: any) => {
      setError(err.response?.data?.detail || 'Failed to create override')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteRollupOverride(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['linkage-map'] })
      queryClient.invalidateQueries({ queryKey: ['rollup-overrides'] })
      setError(null)
    },
    onError: (err: any) => {
      setError(err.response?.data?.detail || 'Failed to delete override')
    },
  })

  const handleDragStart = useCallback((node: LinkageMapNode) => {
    setDragState({ node })
    setError(null)
  }, [])

  const handleDrop = useCallback((target: LinkageMapNode) => {
    if (!dragState) return
    createMutation.mutate({
      source_scope_type: dragState.node.scope_type,
      source_scope_id: dragState.node.id,
      target_scope_type: target.scope_type,
      target_scope_id: target.id,
    })
    setDragState(null)
  }, [dragState, createMutation])

  const handleRemoveOverride = useCallback((id: string) => {
    deleteMutation.mutate(id)
  }, [deleteMutation])

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const expandAll = useCallback(() => {
    if (!tree) return
    const ids = new Set<string>()
    const walk = (nodes: LinkageMapNode[]) => {
      for (const n of nodes) {
        if (n.children.length > 0) ids.add(n.id)
        walk(n.children)
      }
    }
    walk(tree)
    setExpandedIds(ids)
  }, [tree])

  const collapseAll = useCallback(() => {
    setExpandedIds(new Set())
  }, [])

  // Clear drag state on dragEnd anywhere
  const handleDragEnd = useCallback(() => {
    setDragState(null)
  }, [])

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-gray-400 gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading organization tree...
      </div>
    )
  }

  if (!tree || tree.length === 0) {
    return (
      <div className="text-sm text-gray-400 text-center py-12">
        No organization data found.
      </div>
    )
  }

  return (
    <div onDragEnd={handleDragEnd}>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-sst-500" />
            Metric Rollup Linkage
          </h2>
          <p className="text-[11px] text-gray-400 mt-0.5">
            Drag a node onto a higher-level entity to override its rollup target. Changes affect all SQDP metrics.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={expandAll}
            className="text-[11px] text-gray-400 hover:text-sst-500 transition-colors px-2 py-1 rounded hover:bg-gray-50 dark:hover:bg-slate-800"
          >
            Expand all
          </button>
          <button
            onClick={collapseAll}
            className="text-[11px] text-gray-400 hover:text-sst-500 transition-colors px-2 py-1 rounded hover:bg-gray-50 dark:hover:bg-slate-800"
          >
            Collapse all
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-400 px-3 py-2 rounded-lg">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {error}
          <button onClick={() => setError(null)} className="ml-auto">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {(createMutation.isPending || deleteMutation.isPending) && (
        <div className="mb-4 flex items-center gap-2 text-sm text-sst-600 bg-sst-50 dark:bg-sst-900/20 px-3 py-2 rounded-lg">
          <Loader2 className="w-4 h-4 animate-spin" />
          Updating rollup configuration...
        </div>
      )}

      {/* Legend */}
      <div className="mb-4 flex flex-wrap gap-3 text-[10px] text-gray-400">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-orange-400" /> Override (rolls up elsewhere)
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-sst-500" /> Linked (receives override)
        </span>
        <span>Drag to remap | Click <X className="w-2.5 h-2.5 inline" /> to reset</span>
      </div>

      {/* Tree */}
      <div className="border border-gray-200 dark:border-gray-700/50 rounded-xl bg-white dark:bg-slate-900 p-2">
        {tree.map((org) => (
          <TreeNode
            key={org.id}
            node={org}
            depth={0}
            dragState={dragState}
            onDragStart={handleDragStart}
            onDrop={handleDrop}
            onRemoveOverride={handleRemoveOverride}
            expandedIds={expandedIds}
            toggleExpand={toggleExpand}
          />
        ))}
      </div>
    </div>
  )
}
