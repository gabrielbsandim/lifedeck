import { getContainer } from '@/server/container'
import { okSession, readJson } from '@/server/api/respond'
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  sessionCookieOptions,
} from '@/server/session/session'
import { forgetSessionValidity } from '@/server/session/session-validity'
import { route } from '@/server/api/route'

// Changing the password revokes every session, so the caller gets a fresh token
// (cookie for the web, body for the app) to stay signed in on this device.
export function PATCH(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const body = await readJson(request)
    const user = await getContainer().changePassword(userId, body)
    forgetSessionValidity(userId)
    const token = await createSessionToken(userId, new Date())
    const response = okSession(user, token)
    response.cookies.set(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(SESSION_TTL_SECONDS),
    )
    return response
  })
}
