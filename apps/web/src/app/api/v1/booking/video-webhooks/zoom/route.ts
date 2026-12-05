import { NextResponse } from 'next/server'
import {
  verifyZoomSignature,
  zoomUrlValidation,
} from '@lifedeck/infrastructure'
import { getContainer } from '@/server/container'
import { fail } from '@/server/api/respond'
import { withRequestId } from '@/server/api/request-context'
import { appConfig } from '@/server/config'

type ZoomEvent = {
  event?: string
  payload?: { plainToken?: string; user_id?: string }
}

// Zoom calls this when a host removes the app, and Marketplace review
// requires that the tokens are dropped right then.
async function handlePost(request: Request) {
  const secret = appConfig().zoom.webhookSecret ?? ''
  const body = await request.text()
  const signed = verifyZoomSignature({
    secret,
    timestamp: request.headers.get('x-zm-request-timestamp'),
    signature: request.headers.get('x-zm-signature'),
    body,
  })
  if (!signed) {
    return fail('UNAUTHORIZED', 'Bad signature.', 401)
  }
  const event = JSON.parse(body) as ZoomEvent
  const plainToken = event.payload?.plainToken
  if (event.event === 'endpoint.url_validation' && plainToken) {
    return NextResponse.json(zoomUrlValidation(secret, plainToken))
  }
  const userId = event.payload?.user_id
  if (event.event === 'app_deauthorized' && userId) {
    await getContainer().booking.video.revoke('zoom', userId)
  }
  return NextResponse.json({ received: true })
}

export const POST = withRequestId(handlePost)
