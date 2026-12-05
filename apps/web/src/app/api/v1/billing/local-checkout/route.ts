import { localCheckoutRequestSchema } from '@lifedeck/application'
import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { tooManyRequests } from '@/server/api/auth-guard'
import { checkCheckoutRateLimit } from '@/server/api/rate-limit'
import { route } from '@/server/api/route'

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  const ip =
    forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip')
  return ip || '0.0.0.0'
}

export function POST(request: Request) {
  return route(
    request,
    { feature: 'billing', auth: 'session' },
    async userId => {
      const limit = await checkCheckoutRateLimit(`checkout:${userId}`)
      if (!limit.ok) {
        return tooManyRequests(limit)
      }
      const body = localCheckoutRequestSchema.parse(await readJson(request))
      const result = await getContainer().startLocalCheckout({
        ...body,
        userId,
        remoteIp: clientIp(request),
      })
      return ok(result)
    },
  )
}
