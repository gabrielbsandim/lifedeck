import { asEntityId, trialDaysFor } from '@lifedeck/domain'
import type {
  CheckoutInput,
  CheckoutSession,
  HostedCheckoutGateway,
} from '@/ports/payment-gateway'
import type { SubscriptionRepository } from '@/ports/subscription-repository'

type Dependencies = {
  gateway: HostedCheckoutGateway
  subscriptions: SubscriptionRepository
}

export function makeStartCheckout({ gateway, subscriptions }: Dependencies) {
  return async function startCheckout(
    input: Omit<CheckoutInput, 'trialDays'>,
  ): Promise<CheckoutSession> {
    const history = await subscriptions.listByUser(asEntityId(input.userId))
    const trialDays = trialDaysFor(input.plan, history.length > 0)
    return gateway.startCheckout({ ...input, trialDays })
  }
}
