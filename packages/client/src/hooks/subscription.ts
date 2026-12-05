import type { SubscriptionView } from '@lifedeck/application'
import type { HookDeps } from '@/hooks/deps'

export const subscriptionKey = ['billing-subscription'] as const

export function createSubscriptionHooks({
  request,
  useQuery,
  useMutation,
  useQueryClient,
}: HookDeps) {
  function useSubscription(enabled = true) {
    return useQuery({
      queryKey: subscriptionKey,
      queryFn: () =>
        request<{ subscription: SubscriptionView | null }>(
          '/api/v1/billing/subscription',
        ),
      enabled,
    })
  }

  function useCancelSubscription() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: () =>
        request<{ cancelAtPeriodEnd: boolean }>('/api/v1/billing/cancel', {
          method: 'POST',
        }),
      onSettled: () => {
        void queryClient.invalidateQueries({ queryKey: subscriptionKey })
      },
    })
  }

  return { useSubscription, useCancelSubscription }
}
