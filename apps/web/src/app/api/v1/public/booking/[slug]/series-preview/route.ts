import { ok, readJson } from '@/server/api/respond'
import { enforceBookingSlotsLimit } from '@/server/api/booking-guard'
import { publicBookingRoute } from '@/server/api/booking-route'
import type { PublicSeriesPreviewInput } from '@lifedeck/application'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return publicBookingRoute(async booking => {
    const limited = await enforceBookingSlotsLimit(request)
    if (limited) {
      return limited
    }
    const { slug } = await params
    const body = (await readJson(request)) as PublicSeriesPreviewInput
    return ok(await booking.previewPublicSeries(slug, body))
  })
}
