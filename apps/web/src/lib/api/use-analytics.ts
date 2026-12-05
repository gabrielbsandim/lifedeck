import { createAnalyticsHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { analyticsKey } from '@lifedeck/client'
export const { useAnalytics } = createAnalyticsHooks(hookDeps)
