import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const view = await getContainer().listNotifications(userId)
    return ok(view)
  })
}
