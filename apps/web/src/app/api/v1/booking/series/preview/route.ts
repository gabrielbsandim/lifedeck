import { ok, readJson } from '@/server/api/respond'
import { hostBookingRoute } from '@/server/api/booking-route'

// A POST because the plan is a body, but it writes nothing.
export async function POST(request: Request) {
  return hostBookingRoute(request, 'booking:read', async (booking, userId) =>
    ok(await booking.series.preview(userId, await readJson(request))),
  )
}
