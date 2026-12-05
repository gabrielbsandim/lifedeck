import { getContainer } from '@/server/container'
import { ok } from '@/server/api/respond'
import { isFeatureEnabled } from '@/server/api/features'
import { route } from '@/server/api/route'

export function GET(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const container = getContainer()
    const user = await container.getUser(userId)
    const { plan, entitlements } = await container.entitlements.for(userId)
    const features = {
      calendar: isFeatureEnabled('calendar'),
      whatsapp: isFeatureEnabled('whatsapp'),
      billing: isFeatureEnabled('billing'),
      booking: isFeatureEnabled('booking'),
    }
    // Country from the edge, used to pick the billing currency (never the UI
    // language). Absent in local dev; the client falls back to the locale.
    const country = request.headers.get('x-vercel-ip-country')
    return ok({ ...user, plan, entitlements, features, country })
  })
}
