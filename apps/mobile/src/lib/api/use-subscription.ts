import { createSubscriptionHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { subscriptionKey } from '@lifedeck/client'
export const { useSubscription, useCancelSubscription } =
  createSubscriptionHooks(hookDeps)
