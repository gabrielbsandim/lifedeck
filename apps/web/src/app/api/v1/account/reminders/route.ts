import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function PATCH(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const body = await readJson(request)
    const user = await getContainer().setReminderPreferences(userId, body)
    return ok(user)
  })
}
