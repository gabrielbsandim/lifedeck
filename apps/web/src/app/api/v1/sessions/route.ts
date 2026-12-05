import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { SESSION_COOKIE, sessionCookieOptions } from '@/server/session/session'
import { forgetSessionValidity } from '@/server/session/session-validity'
import { route } from '@/server/api/route'

function signedOut() {
  const response = ok({ signedOut: true })
  response.cookies.set(SESSION_COOKIE, '', sessionCookieOptions(0))
  return response
}

// `?scope=all` also kills the tokens held by every other browser and device.
export async function DELETE(request: Request) {
  const scope = new URL(request.url).searchParams.get('scope')
  if (scope !== 'all') {
    return signedOut()
  }
  return route(request, { auth: 'session' }, async userId => {
    await getContainer().revokeSessions(userId)
    forgetSessionValidity(userId)
    return signedOut()
  })
}
