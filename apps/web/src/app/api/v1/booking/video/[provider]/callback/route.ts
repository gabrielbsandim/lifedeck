import { NextResponse } from 'next/server'
import { UnsupportedVideoAccountError } from '@lifedeck/application'
import { getContainer } from '@/server/container'
import { isFeatureEnabled } from '@/server/api/features'
import { requireEntitlement } from '@/server/api/entitlement-guard'
import { getUserIdFromRequest } from '@/server/session/session'
import { oauthStateCookieOptions } from '@/server/session/oauth-state'
import {
  VIDEO_OAUTH_STATE_COOKIE,
  parseVideoProvider,
  readVideoState,
  videoStateValue,
} from '@/server/video/oauth-state'
import { withRequestId } from '@/server/api/request-context'

function back(request: Request, outcome: string): NextResponse {
  const response = NextResponse.redirect(
    new URL(`/booking?video=${outcome}`, request.url),
  )
  response.cookies.set(VIDEO_OAUTH_STATE_COOKIE, '', oauthStateCookieOptions(0))
  return response
}

async function handleGet(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const provider = parseVideoProvider((await params).provider)
  if (!isFeatureEnabled('booking') || !provider) {
    return NextResponse.redirect(new URL('/', request.url))
  }
  const url = new URL(request.url)
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state') ?? ''
  // An install from the Zoom Marketplace lands here with a code but no state.
  // That code cannot be tied to this browser, so it is dropped and the consent
  // starts over from our side, which Zoom answers at once for an added app.
  if (provider === 'zoom' && code && !url.searchParams.has('state')) {
    return NextResponse.redirect(
      new URL(`/api/v1/booking/video/${provider}/connect`, request.url),
    )
  }
  if (!code || readVideoState(request) !== videoStateValue(provider, state)) {
    return back(request, 'error')
  }
  const userId = await getUserIdFromRequest(request)
  if (!userId) {
    return NextResponse.redirect(new URL('/?auth=required', request.url))
  }
  if (await requireEntitlement(userId, 'booking')) {
    return back(request, 'error')
  }
  try {
    await getContainer().booking.video.connect(userId, provider, code)
    return back(request, 'connected')
  } catch (error) {
    return back(
      request,
      error instanceof UnsupportedVideoAccountError ? 'unsupported' : 'error',
    )
  }
}

export const GET = withRequestId(handleGet)
