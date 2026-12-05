import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { requirePremium } from '@/server/api/entitlement-guard'
import { route } from '@/server/api/route'

// Connect a cal.com account with an API key (read-only import of bookings).
// Premium-only, on top of the calendarSync entitlement.
export function POST(request: Request) {
  return route(
    request,
    {
      feature: 'calendar',
      auth: 'calendar:write',
      entitlement: 'calendarSync',
    },
    async userId => {
      const premium = await requirePremium(userId)
      if (premium) {
        return premium
      }
      const body = (await readJson(request)) as {
        email?: unknown
        apiKey?: unknown
      }
      const result = await getContainer().connectCalendarWithCredentials(
        userId,
        {
          provider: 'calcom',
          accountEmail: String(body.email ?? '').trim(),
          secret: String(body.apiKey ?? '').trim(),
        },
      )
      await getContainer()
        .pullCalendarChanges(userId, { force: true })
        .catch(() => undefined)
      return ok(result, 201)
    },
  )
}
