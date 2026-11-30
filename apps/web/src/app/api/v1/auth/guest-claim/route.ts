import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import { fail, handleError, ok } from '@/server/api/respond'
import { enforceAuthRateLimit } from '@/server/api/auth-guard'
import { issueGuestClaimTicket } from '@/server/session/guest-claim'
import { getUserIdFromRequest } from '@/server/session/session'

// The guest app asks for a ticket before it opens the Google sign-in in the
// system browser, so the callback can carry the guest's lists over to the
// Google account. Only a guest without an email may hold one.
export async function POST(request: Request) {
  try {
    const userId = await getUserIdFromRequest(request)
    if (!userId) {
      return fail('UNAUTHORIZED', 'Authentication required.', 401)
    }
    const limited = await enforceAuthRateLimit(request, 'guest-claim', userId)
    if (limited instanceof NextResponse) {
      return limited
    }
    const user = await getContainer().getUser(userId)
    if (!user.isGuest || user.email) {
      return fail(
        'VALIDATION_ERROR',
        'Only a guest account can be claimed.',
        422,
      )
    }
    const ticket = await issueGuestClaimTicket(userId)
    if (!ticket) {
      return fail(
        'SERVICE_UNAVAILABLE',
        'Sign-in is unavailable right now.',
        503,
      )
    }
    return ok({ ticket })
  } catch (error) {
    return handleError(error)
  }
}
