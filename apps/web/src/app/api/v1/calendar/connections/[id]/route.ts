import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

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
      await getContainer().disconnectCalendar(userId, id)
      return ok({ disconnected: true })
    },
  )
}
