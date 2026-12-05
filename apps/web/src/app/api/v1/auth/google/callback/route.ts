import { NextResponse } from 'next/server'
import { log } from '@/server/api/logger'
import { getContainer } from '@/server/container'
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  sessionCookieOptions,
} from '@/server/session/session'
import {
  OAUTH_STATE_COOKIE,
  oauthStateCookieOptions,
  parseOAuthStateCookie,
} from '@/server/session/oauth-state'
import {
  challengeOfNativeState,
  isNativeAuthState,
  issueNativeAuthCode,
  nativeAuthRedirect,
} from '@/server/session/native-auth'
import {
  GUEST_CLAIM_COOKIE,
  parseGuestClaimCookie,
  redeemGuestClaimTicket,
} from '@/server/session/guest-claim'
import { getUserIdFromRequest } from '@/server/session/session'
import { forgetSessionValidity } from '@/server/session/session-validity'
import { resolveLocaleFromHeader } from '@/lib/i18n/get-locale'
import { withRequestId } from '@/server/api/request-context'

// The system browser behind a native sign-in has no app session, so the guest
// to carry over comes from the claim ticket the app put in a cookie. The
// ticket is single use and wins over a stray web session in that browser.
async function resolveGuestId(
  request: Request,
  native: boolean,
): Promise<string | null> {
  const ticket = native ? parseGuestClaimCookie(request) : null
  const claimed = ticket ? await redeemGuestClaimTicket(ticket) : null
  return claimed ?? (await getUserIdFromRequest(request))
}

function clearHandoffCookies(response: NextResponse): void {
  response.cookies.set(OAUTH_STATE_COOKIE, '', oauthStateCookieOptions(0))
  response.cookies.set(GUEST_CLAIM_COOKIE, '', oauthStateCookieOptions(0))
}

async function handleGet(request: Request) {
  const url = new URL(request.url)
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const expectedState = parseOAuthStateCookie(request)
  const native = isNativeAuthState(state)

  function failure(): NextResponse {
    return native
      ? NextResponse.redirect(nativeAuthRedirect({ error: 'auth_failed' }))
      : NextResponse.redirect(new URL('/?auth=error', request.url))
  }

  if (!code || !state || state !== expectedState) {
    return failure()
  }

  try {
    const guestId = await resolveGuestId(request, native)
    // A native sign-in runs in the system browser, so its header still carries
    // the phone's language for a brand-new account.
    const locale = resolveLocaleFromHeader(
      request.headers.get('accept-language'),
    )
    const user = await getContainer().signInWithGoogle(code, guestId, locale)
    if (user.id === guestId) {
      forgetSessionValidity(user.id)
    }
    const token = await createSessionToken(user.id, new Date())

    if (native) {
      // The app has no cookie jar, and a session token in a custom-scheme URL
      // is interceptable, so hand over a single-use code it exchanges over
      // HTTPS instead.
      const handoff = await issueNativeAuthCode(
        token,
        challengeOfNativeState(state),
      )
      if (!handoff) {
        return failure()
      }
      const response = NextResponse.redirect(
        nativeAuthRedirect({ code: handoff }),
      )
      clearHandoffCookies(response)
      return response
    }

    const response = NextResponse.redirect(new URL('/', request.url))
    response.cookies.set(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(SESSION_TTL_SECONDS),
    )
    clearHandoffCookies(response)
    return response
  } catch (error) {
    log('error', 'google sign-in callback failed', {
      error: error instanceof Error ? error.message : String(error),
    })
    return failure()
  }
}

export const GET = withRequestId(handleGet)
