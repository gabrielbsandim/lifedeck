import { NextResponse } from 'next/server'
import { getContainer } from '@/server/container'
import { fail, handleError, okSession, readJson } from '@/server/api/respond'
import { enforceAuthRateLimit } from '@/server/api/auth-guard'
import { claimNativeAuthCode } from '@/server/session/native-auth'
import { readSessionToken } from '@/server/session/session'
import { withRequestId } from '@/server/api/request-context'

// Exchanges the single-use code the Google callback deep-linked to the app for
// the real session token. The code is consumed on read, so a replay fails, and
// one issued against a PKCE challenge also needs the verifier that made it.
async function handlePost(request: Request) {
  try {
    const body = (await readJson(request)) as {
      code?: unknown
      verifier?: unknown
    }
    const code = typeof body.code === 'string' ? body.code.trim() : ''
    if (!code) {
      return fail('VALIDATION_ERROR', 'A code is required.', 422)
    }
    const limited = await enforceAuthRateLimit(request, 'native-auth', code)
    if (limited instanceof NextResponse) {
      return limited
    }
    const verifier = typeof body.verifier === 'string' ? body.verifier : null
    const token = await claimNativeAuthCode(code, verifier)
    const userId = token ? await readSessionToken(token) : null
    if (!token || !userId) {
      return fail('UNAUTHORIZED', 'The sign-in code is invalid.', 401)
    }
    const user = await getContainer().getUser(userId)
    return okSession(user, token)
  } catch (error) {
    return handleError(error)
  }
}

export const POST = withRequestId(handlePost)
