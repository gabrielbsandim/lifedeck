import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import { browserCaller } from '@/server/api/browser-caller'
import { requireFeature } from '@/server/api/entitlement-guard'
import { oauthStateCookieOptions } from '@/server/session/oauth-state'
import {
  VIDEO_OAUTH_STATE_COOKIE,
  parseVideoProvider,
  videoStateValue,
} from '@/server/video/oauth-state'
import { withRequestId } from '@/server/api/request-context'

async function handleGet(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const provider = parseVideoProvider((await params).provider)
  const gate = requireFeature('booking')
  if (gate || !provider) {
    return NextResponse.redirect(new URL('/', request.url))
  }
  const failed = new URL('/booking?video=error', request.url)
  const userId = await browserCaller(request, 'booking', () =>
    NextResponse.redirect(failed),
  )
  if (userId instanceof NextResponse) {
    return userId
  }
  const state = randomUUID()
  try {
    const url = getContainer().booking.video.authUrl(provider, state, userId)
    const response = NextResponse.redirect(url)
    response.cookies.set(
      VIDEO_OAUTH_STATE_COOKIE,
      videoStateValue(provider, state),
      oauthStateCookieOptions(600),
    )
    return response
  } catch {
    return NextResponse.redirect(failed)
  }
}

export const GET = withRequestId(handleGet)
