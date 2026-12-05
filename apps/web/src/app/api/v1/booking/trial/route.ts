import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'
import type { BookingContainer } from '@/server/booking-container'
import { withRequestId } from '@/server/api/request-context'

// Outside hostBookingRoute on purpose: a user without the entitlement is exactly
// who reads and starts the trial.
function trialRoute(
  request: Request,
  scope: 'booking:read' | 'booking:write',
  run: (booking: BookingContainer, userId: string) => Promise<unknown>,
): Promise<Response> {
  return route(request, { feature: 'booking', auth: scope }, async userId =>
    ok(await run(getContainer().booking, userId)),
  )
}

async function handleGet(request: Request) {
  return trialRoute(request, 'booking:read', (booking, userId) =>
    booking.getTrial(userId),
  )
}

async function handlePost(request: Request) {
  return trialRoute(request, 'booking:write', (booking, userId) =>
    booking.startTrial(userId),
  )
}

export const GET = withRequestId(handleGet)
export const POST = withRequestId(handlePost)
