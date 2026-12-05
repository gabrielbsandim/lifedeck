import type { AnalyticsView } from '@lifedeck/application'
import type { HookDeps } from '@/hooks/deps'

export const analyticsKey = (days: number) => ['analytics', days] as const

export function createAnalyticsHooks({ request, useQuery }: HookDeps) {
  function useAnalytics(days: number) {
    return useQuery({
      queryKey: analyticsKey(days),
      queryFn: () => request<AnalyticsView>(`/api/v1/analytics?days=${days}`),
    })
  }

  return { useAnalytics }
}
