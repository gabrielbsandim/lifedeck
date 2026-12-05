import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function POST(request: Request) {
  return route(
    request,
    { feature: 'billing', auth: 'session' },
    async userId => {
      const result = await getContainer().cancelSubscription(userId)
      return ok(result)
    },
  )
}
