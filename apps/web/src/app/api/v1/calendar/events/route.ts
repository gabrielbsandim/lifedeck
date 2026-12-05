import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(request: Request) {
  return route(
    request,
    { feature: 'calendar', auth: 'calendar:read', entitlement: 'calendarSync' },
    async userId => {
      const url = new URL(request.url)
      const events = await getContainer().listCalendarEvents(userId, {
        from: url.searchParams.get('from') ?? '',
        to: url.searchParams.get('to') ?? '',
      })
      return ok(events)
    },
  )
}

export function POST(request: Request) {
  return route(
    request,
    {
      feature: 'calendar',
      auth: 'calendar:write',
      entitlement: 'calendarSync',
    },
    async userId => {
      const body = await readJson(request)
      const event = await getContainer().createCalendarEvent(userId, body)
      return ok(event, 201)
    },
  )
}
