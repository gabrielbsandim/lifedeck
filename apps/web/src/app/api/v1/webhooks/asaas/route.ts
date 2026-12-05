import { getContainer } from '@/server/container'
import { handleError, ok } from '@/server/api/respond'
import { requireFeature } from '@/server/api/entitlement-guard'
import { reportRejectedWebhook } from '@/server/api/webhook-alert'
import { withRequestId } from '@/server/api/request-context'

async function handlePost(request: Request) {
  try {
    const gate = requireFeature('billing')
    if (gate) {
      return gate
    }
    const rawBody = await request.text()
    const token = request.headers.get('asaas-access-token')
    const result = await getContainer().handleSubscriptionWebhook(
      'asaas',
      rawBody,
      token,
    )
    return ok(result)
  } catch (error) {
    await reportRejectedWebhook('asaas', error)
    return handleError(error)
  }
}

export const POST = withRequestId(handlePost)
