import { getContainer } from '@/server/container'
import { fail, ok, readJson } from '@/server/api/respond'
import { isFeatureEnabled } from '@/server/api/features'
import {
  checkGenerateRateLimit,
  rateLimitHeaders,
} from '@/server/api/rate-limit'
import { route } from '@/server/api/route'

export function POST(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const rate = await checkGenerateRateLimit(`generate:${userId}`)
    if (!rate.ok) {
      return fail('RATE_LIMITED', 'Too many requests.', 429, undefined, {
        headers: rateLimitHeaders(rate),
      })
    }
    const container = getContainer()
    const metered = isFeatureEnabled('v2')
    if (metered) {
      await container.consumeCredits(userId, 'listGeneration')
    }
    try {
      const body = await readJson(request)
      const draft = await container.generateList(body)
      return ok(draft)
    } catch (error) {
      // The credit was charged before generation; a runtime failure (bad body
      // or model error) must not leave the user billed for nothing.
      if (metered) {
        await container.refundCredits(userId, 'listGeneration').catch(() => {})
      }
      throw error
    }
  })
}
