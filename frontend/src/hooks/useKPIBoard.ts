import { useQuery } from '@tanstack/react-query'
import { getBoard, getBoardActions } from '../api/kpi'

export function useKPIBoard(cellId: string | undefined, month?: string) {
  const board = useQuery({
    queryKey: ['kpi-board', cellId, month],
    queryFn: () => getBoard(cellId!, month),
    enabled: !!cellId,
  })

  const actions = useQuery({
    queryKey: ['kpi-actions', cellId, month],
    queryFn: () => getBoardActions(cellId!, month),
    enabled: !!cellId,
  })

  return { board, actions }
}
