import { describe, expect, it, vi } from 'vitest'
import { Subscription, asEntityId } from '@lifedeck/domain'
import { makeStartCheckout } from '@/use-cases/start-checkout'
import { InMemorySubscriptionRepository } from '@/testing/in-memory-subscription-repository'
import type { HostedCheckoutGateway } from '@/ports/payment-gateway'

function fakeGateway(): HostedCheckoutGateway {
  return {
    provider: 'stripe',
    startCheckout: vi.fn().mockResolvedValue({ url: 'https://stripe/pay' }),
    parseWebhook: vi.fn().mockResolvedValue(null),
    cancelSubscription: vi.fn(),
  }
}

const USER_ID = '11111111-1111-4111-8111-111111111111'

const checkout = {
  userId: USER_ID,
  email: 'a@b.com',
  plan: 'pro' as const,
  interval: 'monthly' as const,
  successUrl: 'https://s',
  cancelUrl: 'https://c',
}

describe('startCheckout', () => {
  it('opens the hosted checkout with the first time trial', async () => {
    const gateway = fakeGateway()
    const start = makeStartCheckout({
      gateway,
      subscriptions: new InMemorySubscriptionRepository(),
    })

    const session = await start(checkout)

    expect(session).toEqual({ url: 'https://stripe/pay' })
    expect(gateway.startCheckout).toHaveBeenCalledWith({
      ...checkout,
      trialDays: 7,
    })
  })

  it('charges at once when the user already had a subscription', async () => {
    const gateway = fakeGateway()
    const subscriptions = new InMemorySubscriptionRepository()
    await subscriptions.save(
      Subscription.create({
        id: asEntityId('dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
        userId: asEntityId(USER_ID),
        plan: 'pro',
        status: 'canceled',
        provider: 'stripe',
        providerRef: 'sub_old',
        currentPeriodEnd: null,
        now: new Date('2026-06-24T10:00:00.000Z'),
      }),
    )
    const start = makeStartCheckout({ gateway, subscriptions })

    await start(checkout)

    expect(gateway.startCheckout).toHaveBeenCalledWith({
      ...checkout,
      trialDays: 0,
    })
  })
})
