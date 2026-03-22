import { useQuery } from '@tanstack/react-query'
import { getDataEntryForm } from '../api/kpi'

export function useDataEntry(cellId: string | null, entryDate: string | null) {
  return useQuery({
    queryKey: ['data-entry', cellId, entryDate],
    queryFn: () => getDataEntryForm(cellId!, entryDate!),
    enabled: !!cellId && !!entryDate,
  })
}
