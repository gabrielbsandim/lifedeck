import { fail, ok } from '@/server/api/respond'
import { hostBookingRoute } from '@/server/api/booking-route'
import { parseVideoProvider } from '@/server/video/oauth-state'

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const provider = parseVideoProvider((await params).provider)
  if (!provider) {
    return fail('NOT_FOUND', 'Not found.', 404)
  }
  return hostBookingRoute(request, 'booking:write', async (booking, userId) => {
    await booking.video.disconnect(userId, provider)
    return ok({ disconnected: true })
  })
}
