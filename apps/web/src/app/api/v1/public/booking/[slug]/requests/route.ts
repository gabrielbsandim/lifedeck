import { ok, readJson } from '@/server/api/respond'
import {
  enforceBookingRequestLimit,
  isHoneypotFilled,
  rejectBot,
} from '@/server/api/booking-guard'
import { publicBookingRoute } from '@/server/api/booking-route'
import type { RequestBookingInput } from '@lifedeck/application'
import { withRequestId } from '@/server/api/request-context'

async function handlePost(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return publicBookingRoute(async booking => {
    const blocked = await rejectBot()
    if (blocked) {
      return blocked
    }
    const body = (await readJson(request)) as RequestBookingInput
    if (isHoneypotFilled(body)) {
      return ok(null, 202)
    }
    const limited = await enforceBookingRequestLimit(
      request,
      String(body.email ?? ''),
    )
    if (limited) {
      return limited
    }
    const { slug } = await params
    return ok(await booking.request(slug, body), 201)
  })
}

export const POST = withRequestId(handlePost)
