// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WebhookSignatureError } from '@lifedeck/application'
import { POST as asaas } from '@/app/api/v1/webhooks/asaas/route'
import { POST as stripe } from '@/app/api/v1/webhooks/stripe/route'

const handleSubscriptionWebhook = vi.fn()

vi.mock('@/server/container', () => ({
  getContainer: () => ({ handleSubscriptionWebhook }),
}))
vi.mock('@/server/api/entitlement-guard', () => ({
  requireFeature: () => null,
}))

function delivery(header: string, value: string): Request {
  return new Request('https://lifedeck.test/api/v1/webhooks', {
    method: 'POST',
    headers: { [header]: value },
    body: '{"event":"x"}',
  })
}

const PROVIDERS = [
  ['stripe', stripe, 'stripe-signature'],
  ['asaas', asaas, 'asaas-access-token'],
] as const

describe.each(PROVIDERS)('%s webhook', (provider, post, header) => {
  beforeEach(() => {
    handleSubscriptionWebhook.mockReset()
  })

  it('hands the raw body and the credential to the use case', async () => {
    handleSubscriptionWebhook.mockResolvedValue({ handled: true })

    const response = await post(delivery(header, 'credential'))

    expect(response.status).toBe(200)
    expect(handleSubscriptionWebhook).toHaveBeenCalledWith(
      provider,
      '{"event":"x"}',
      'credential',
    )
  })

  it('answers a delivery that fails verification with 401, so the provider retries', async () => {
    handleSubscriptionWebhook.mockRejectedValue(new WebhookSignatureError())

    const response = await post(delivery(header, 'forged'))

    expect(response.status).toBe(401)
    expect((await response.json()).error.code).toBe('UNAUTHORIZED')
  })

  it('acknowledges an authentic event the app does not act on', async () => {
    handleSubscriptionWebhook.mockResolvedValue({ handled: false })

    const response = await post(delivery(header, 'credential'))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      data: { handled: false },
    })
  })
})
