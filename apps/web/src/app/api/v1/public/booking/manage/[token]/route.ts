import { ok } from '@/server/api/respond'
import { enforceBookingSlotsLimit } from '@/server/api/booking-guard'
import { publicBookingRoute } from '@/server/api/booking-route'
import { withRequestId } from '@/server/api/request-context'

async function handleGet(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  return publicBookingRoute(async booking => {
    const limited = await enforceBookingSlotsLimit(request)
    if (limited) {
      return limited
    }
    const { token } = await params
    return ok(await booking.getManaged(token))
  })
}

export const GET = withRequestId(handleGet)
