import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(
    request,
    { feature: 'calendar', auth: 'calendar:read', entitlement: 'calendarSync' },
    async userId => {
      const { id } = await params
      const event = await getContainer().getCalendarEvent(userId, id)
      return ok(event)
    },
  )
}

export function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(
    request,
    {
      feature: 'calendar',
      auth: 'calendar:write',
      entitlement: 'calendarSync',
    },
    async userId => {
      const { id } = await params
      const body = await readJson(request)
      const event = await getContainer().updateCalendarEvent(userId, id, body)
      return ok(event)
    },
  )
}

export function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return route(
    request,
    {
      feature: 'calendar',
      auth: 'calendar:write',
      entitlement: 'calendarSync',
    },
    async userId => {
      const { id } = await params
      await getContainer().deleteCalendarEvent(userId, id)
      return ok({ deleted: true })
    },
  )
}
