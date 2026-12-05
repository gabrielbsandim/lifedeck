import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(request: Request) {
  return route(
    request,
    { feature: 'calendar', auth: 'calendar:read', entitlement: 'calendarSync' },
    async userId => {
      const connections = await getContainer().listCalendarConnections(userId)
      return ok(connections)
    },
  )
}
