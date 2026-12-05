import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

// Smart scheduling: propose free slots. Reading the calendar only (booking a
// chosen slot goes through POST /calendar/events), so this needs calendar:read
// plus the Premium `smartScheduling` entitlement.
export function POST(request: Request) {
  return route(
    request,
    {
      feature: 'calendar',
      auth: 'calendar:read',
      entitlement: 'smartScheduling',
    },
    async userId => {
      const body = await readJson(request)
      const slots = await getContainer().findFreeSlots(userId, body)
      return ok(slots)
    },
  )
}
