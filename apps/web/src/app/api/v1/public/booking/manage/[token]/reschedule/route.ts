import { ok, readJson } from '@/server/api/respond'
import { enforceBookingSlotsLimit } from '@/server/api/booking-guard'
import { publicBookingRoute } from '@/server/api/booking-route'
import { withRequestId } from '@/server/api/request-context'

async function handlePost(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  return publicBookingRoute(async booking => {
    const limited = await enforceBookingSlotsLimit(request)
    if (limited) {
      return limited
    }
    const { token } = await params
    const body = (await readJson(request)) as { startsAt: string }
    return ok(await booking.rescheduleByToken(token, body))
  })
}

export const POST = withRequestId(handlePost)
