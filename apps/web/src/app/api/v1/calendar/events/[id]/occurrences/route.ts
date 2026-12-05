import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

// Edit a single occurrence ("this event only") of the recurring series [id].
export function POST(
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
      const event = await getContainer().updateCalendarOccurrence(
        userId,
        id,
        body,
      )
      return ok(event)
    },
  )
}

// Remove a single occurrence ("this event only") of the recurring series [id].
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
      const occurrenceStart = new URL(request.url).searchParams.get(
        'occurrenceStart',
      )
      await getContainer().deleteCalendarOccurrence(
        userId,
        id,
        occurrenceStart ?? '',
      )
      return ok({ deleted: true })
    },
  )
}
