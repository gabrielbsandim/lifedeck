import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { requirePremium } from '@/server/api/entitlement-guard'
import { route } from '@/server/api/route'

// Connect an Apple (iCloud) calendar with an Apple ID + app-specific password.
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
        appPassword?: unknown
      }
      const result = await getContainer().connectCalendarWithCredentials(
        userId,
        {
          provider: 'apple',
          accountEmail: String(body.email ?? '').trim(),
          secret: String(body.appPassword ?? '').trim(),
        },
      )
      // Seed the new calendar's events immediately; a failure here is non-fatal
      // (the periodic reconcile will catch up).
      await getContainer()
        .pullCalendarChanges(userId, { force: true })
        .catch(() => undefined)
      return ok(result, 201)
    },
  )
}
