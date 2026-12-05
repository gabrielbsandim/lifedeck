import { checkoutRequestSchema } from '@lifedeck/application'
import { getContainer } from '@/server/container'
import { ok, readJson } from '@/server/api/respond'
import { siteUrl } from '@/lib/site'
import { route } from '@/server/api/route'

export function POST(request: Request) {
  return route(
    request,
    { feature: 'billing', auth: 'session' },
    async userId => {
      const body = checkoutRequestSchema.parse(await readJson(request))
      const container = getContainer()
      const user = await container.getUser(userId)
      const base = siteUrl()
      const session = await container.startCheckout({
        userId,
        email: user.email ?? null,
        plan: body.plan,
        interval: body.interval,
        market: body.market,
        successUrl: `${base}/settings/billing?status=success`,
        cancelUrl: `${base}/settings/billing?status=cancelled`,
      })
      return ok({ url: session.url })
    },
  )
}
