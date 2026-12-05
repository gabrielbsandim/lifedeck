import { createCalendarConnectionsHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { calendarConnectionsKey } from '@lifedeck/client'
export const {
  useCalendarConnections,
  useDisconnectCalendar,
  useConnectAppleCalendar,
  useConnectCalcomCalendar,
  useSetDefaultCalendar,
} = createCalendarConnectionsHooks(hookDeps)
