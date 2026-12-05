import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import {
  GUEST_CLAIM_COOKIE,
  GUEST_CLAIM_TTL_SECONDS,
  isGuestClaimTicket,
} from '@/server/session/guest-claim'
import {
  OAUTH_STATE_COOKIE,
  oauthStateCookieOptions,
} from '@/server/session/oauth-state'
import { isPkceChallenge, nativeAuthState } from '@/server/session/native-auth'
import { withRequestId } from '@/server/api/request-context'

async function handleGet(request: Request) {
  const params = new URL(request.url).searchParams
  // `platform=native` marks the state so the callback hands the session to the
  // app over a single-use code instead of setting a browser cookie.
  const native = params.get('platform') === 'native'
  const challenge = params.get('challenge')
  const state = native
    ? nativeAuthState(isPkceChallenge(challenge) ? challenge : undefined)
    : randomUUID()
  const url = getContainer().getGoogleAuthUrl(state)

  const response = NextResponse.redirect(url)
  response.cookies.set(OAUTH_STATE_COOKIE, state, oauthStateCookieOptions(600))

  // The ticket rides in its own cookie, not in the state that Google echoes
  // and logs, so it only ever travels between this browser and this origin.
  const ticket = params.get('ticket')
  if (native && isGuestClaimTicket(ticket)) {
    response.cookies.set(
      GUEST_CLAIM_COOKIE,
      ticket,
      oauthStateCookieOptions(GUEST_CLAIM_TTL_SECONDS),
    )
  }
  return response
}

export const GET = withRequestId(handleGet)
