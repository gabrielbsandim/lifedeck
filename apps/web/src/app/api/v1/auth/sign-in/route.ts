import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import { handleError, okSession, readJson } from '@/server/api/respond'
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

async function handlePost(request: Request) {
  try {
    const body = await readJson(request)
    const email =
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    // The second budget counts the account across every IP, so spreading the
    // guesses over many addresses buys nothing.
    const limited =
      (await enforceAuthRateLimit(request, 'sign-in', email)) ??
      (email ? await enforceIdentityRateLimit('sign-in-account', email) : null)
    if (limited instanceof NextResponse) {
      return limited
    }
    const user = await getContainer().signInWithEmail(body)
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
