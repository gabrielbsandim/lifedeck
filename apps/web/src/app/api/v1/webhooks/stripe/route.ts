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
    const signature = request.headers.get('stripe-signature')
    const result = await getContainer().handleSubscriptionWebhook(
      'stripe',
      rawBody,
      signature,
    )
    return ok(result)
  } catch (error) {
    await reportRejectedWebhook('stripe', error)
    return handleError(error)
  }
}

export const POST = withRequestId(handlePost)
