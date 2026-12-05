import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import { handleError, okSession } from '@/server/api/respond'
import {
  enforceAuthRateLimit,
  enforceIdentityRateLimit,
} from '@/server/api/auth-guard'
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  sessionCookieOptions,
} from '@/server/session/session'
import { withRequestId } from '@/server/api/request-context'

// The per-email budget caps wrong guesses at the 6 digit code however many IPs
// they come from; a wrong guess answers with the same generic error as expiry.
async function handlePost(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const email =
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const limited =
      (await enforceAuthRateLimit(request, 'reset-password', email)) ??
      (await enforceIdentityRateLimit('reset-password', email))
    if (limited instanceof NextResponse) {
      return limited
    }
    const user = await getContainer().confirmPasswordReset(body)
    const token = await createSessionToken(user.id, new Date())

    const response = okSession(user, token)
    response.cookies.set(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(SESSION_TTL_SECONDS),
    )
    return response
  } catch (error) {
    return handleError(error)
  }
}

export const POST = withRequestId(handlePost)
