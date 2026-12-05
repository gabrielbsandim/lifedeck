import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(request: Request) {
  return route(request, { auth: 'analytics:read' }, async userId => {
    const url = new URL(request.url)
    const parsed = Number(url.searchParams.get('days'))
    const days = Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
    const analytics = await getContainer().getAnalytics(userId, { days })
    return ok(analytics)
  })
}
