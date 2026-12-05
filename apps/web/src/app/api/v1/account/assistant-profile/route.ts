import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { route } from '@/server/api/route'

// Saves the durable assistant memory (home/work, routine hours, brief settings,
// people, notes). Session-gated like the rest of the account surface.
export function PATCH(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const body = await readJson(request)
    const user = await getContainer().setAssistantProfile(userId, body)
    return ok(user)
  })
}
