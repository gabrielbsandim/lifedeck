import { handleError, ok } from '@/server/api/respond'
import { log } from '@/server/api/logger'
import { enforcePublicRateLimit } from '@/server/api/public-guard'
import { withRequestId } from '@/server/api/request-context'

async function handlePost(request: Request) {
  try {
    const limited = await enforcePublicRateLimit(request, 'vitals')
    if (limited) {
      return limited
    }
    const body = (await request.json().catch(() => null)) as {
      name?: unknown
      value?: unknown
      rating?: unknown
      id?: unknown
    } | null
    if (body && typeof body.name === 'string') {
      log('info', 'web-vital', {
        name: body.name,
        value: typeof body.value === 'number' ? body.value : null,
        rating: typeof body.rating === 'string' ? body.rating : null,
        id: typeof body.id === 'string' ? body.id : null,
      })
    }
    return ok({ received: true })
  } catch (error) {
    return handleError(error)
  }
}

export const POST = withRequestId(handlePost)
