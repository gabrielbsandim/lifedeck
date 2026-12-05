import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { route } from '@/server/api/route'

export function GET(request: Request) {
  return route(
    request,
    { feature: 'billing', auth: 'session' },
    async userId => {
      const subscription = await getContainer().getSubscription(userId)
      return ok({ subscription })
    },
  )
}
