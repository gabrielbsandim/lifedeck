import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { SESSION_COOKIE, sessionCookieOptions } from '@/server/session/session'
import { route } from '@/server/api/route'

export function PATCH(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const body = await readJson(request)
    const user = await getContainer().renameUser(userId, body)
    return ok(user)
  })
}

export function DELETE(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    await getContainer().deleteUser(userId)
    const response = ok({ deleted: true })
    response.cookies.set(SESSION_COOKIE, '', sessionCookieOptions(0))
    return response
  })
}
