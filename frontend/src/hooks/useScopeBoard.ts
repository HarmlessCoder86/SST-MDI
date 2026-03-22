import { useQuery } from '@tanstack/react-query'
import { getScopeBoard, getScopeBoardActions } from '../api/kpi'

export function useScopeBoard(scopeType: string | undefined, scopeId: string | undefined, month?: string) {
  const board = useQuery({
    queryKey: ['scope-board', scopeType, scopeId, month],
    queryFn: () => getScopeBoard(scopeType!, scopeId!, month),
    enabled: !!scopeType && !!scopeId,
  })

  const actions = useQuery({
    queryKey: ['scope-actions', scopeType, scopeId, month],
    queryFn: () => getScopeBoardActions(scopeType!, scopeId!, month),
    enabled: !!scopeType && !!scopeId,
  })

  return { board, actions }
}
