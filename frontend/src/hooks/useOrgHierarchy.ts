import { useQuery } from '@tanstack/react-query'
import { getHierarchy } from '../api/org'

export function useOrgHierarchy() {
  return useQuery({
    queryKey: ['hierarchy'],
    queryFn: getHierarchy,
  })
}
