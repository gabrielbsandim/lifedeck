// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import { WebhookSignatureError } from '@lifedeck/application'
import {
  reportRejectedWebhook,
  resetWebhookAlerts,
} from '@/server/api/webhook-alert'

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))

const captureMessage = vi.mocked(Sentry.captureMessage)

describe('reportRejectedWebhook', () => {
  beforeEach(() => {
    resetWebhookAlerts()
    captureMessage.mockClear()
  })

  it('raises a rejected signature once per provider', () => {
    reportRejectedWebhook('asaas', new WebhookSignatureError(), 0)
    reportRejectedWebhook('stripe', new WebhookSignatureError(), 0)

    expect(captureMessage).toHaveBeenCalledTimes(2)
    expect(captureMessage).toHaveBeenCalledWith(
      'Billing webhook rejected: asaas',
      expect.objectContaining({
        level: 'error',
        fingerprint: ['billing-webhook-rejected', 'asaas'],
      }),
    )
  })

  it('stays quiet for ten minutes, then raises again', () => {
    reportRejectedWebhook('asaas', new WebhookSignatureError(), 0)
    reportRejectedWebhook('asaas', new WebhookSignatureError(), 9 * 60_000)
    expect(captureMessage).toHaveBeenCalledTimes(1)

    reportRejectedWebhook('asaas', new WebhookSignatureError(), 10 * 60_000)
    expect(captureMessage).toHaveBeenCalledTimes(2)
  })

  it('ignores any other failure', () => {
    reportRejectedWebhook('asaas', new Error('database is down'))

    expect(captureMessage).not.toHaveBeenCalled()
  })
})
