import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(request: Request) {
  return route(request, { feature: 'v2', auth: 'session' }, async userId => {
    const usage = await getContainer().getUsage(userId)
    return ok(usage)
  })
}
