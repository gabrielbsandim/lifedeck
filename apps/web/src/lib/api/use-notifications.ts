import { createNotificationsHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { notificationsKey } from '@lifedeck/client'
export const {
  useNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
} = createNotificationsHooks(hookDeps)
