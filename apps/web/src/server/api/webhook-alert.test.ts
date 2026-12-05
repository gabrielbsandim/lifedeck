// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import { WebhookSignatureError } from '@lifedeck/application'
import {
  readRejectedWebhooks,
  rejectedWebhookKey,
  reportRejectedWebhook,
  resetWebhookAlerts,
} from '@/server/api/webhook-alert'
import { log } from '@/server/api/logger'

const incr = vi.fn()
const expire = vi.fn()
const mget = vi.fn()
const config = {
  redis: {
    url: undefined as string | undefined,
    token: undefined as string | undefined,
  },
}

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))
vi.mock('@/server/config', () => ({ appConfig: () => config }))
vi.mock('@upstash/redis', () => ({
  Redis: class {
    incr = (key: string) => incr(key)
    expire = (key: string, seconds: number) => expire(key, seconds)
    mget = (...keys: string[]) => mget(...keys)
  },
}))

const captureMessage = vi.mocked(Sentry.captureMessage)
const NOON = Date.parse('2026-12-05T12:00:00.000Z')

describe('reportRejectedWebhook', () => {
  beforeEach(() => {
    resetWebhookAlerts()
    vi.resetAllMocks()
    config.redis = { url: undefined, token: undefined }
  })

  it('raises a rejected signature once per provider', async () => {
    await reportRejectedWebhook('asaas', new WebhookSignatureError(), 0)
    await reportRejectedWebhook('stripe', new WebhookSignatureError(), 0)

    expect(captureMessage).toHaveBeenCalledTimes(2)
    expect(captureMessage).toHaveBeenCalledWith(
      'Billing webhook rejected: asaas',
      expect.objectContaining({
        level: 'error',
        extra: { rejectedToday: null },
        fingerprint: ['billing-webhook-rejected', 'asaas'],
      }),
    )
  })

  it('stays quiet for ten minutes, then raises again', async () => {
    await reportRejectedWebhook('asaas', new WebhookSignatureError(), 0)
    await reportRejectedWebhook(
      'asaas',
      new WebhookSignatureError(),
      9 * 60_000,
    )
    expect(captureMessage).toHaveBeenCalledTimes(1)

    await reportRejectedWebhook(
      'asaas',
      new WebhookSignatureError(),
      10 * 60_000,
    )
    expect(captureMessage).toHaveBeenCalledTimes(2)
  })

  it('ignores any other failure', async () => {
    await reportRejectedWebhook('asaas', new Error('database is down'))

    expect(captureMessage).not.toHaveBeenCalled()
    expect(incr).not.toHaveBeenCalled()
  })

  describe('with Redis', () => {
    beforeEach(() => {
      config.redis = { url: 'https://redis.test', token: 'token' }
    })

    it('counts every rejection of the day, the quiet ones included', async () => {
      incr.mockResolvedValueOnce(1).mockResolvedValueOnce(2)

      await reportRejectedWebhook('stripe', new WebhookSignatureError(), NOON)
      await reportRejectedWebhook(
        'stripe',
        new WebhookSignatureError(),
        NOON + 1000,
      )

      const key = 'lifedeck/webhook-rejected/stripe/2026-12-05'
      expect(rejectedWebhookKey('stripe', NOON)).toBe(key)
      expect(incr.mock.calls).toEqual([[key], [key]])
      expect(expire).toHaveBeenCalledWith(key, 691_200)
      expect(captureMessage).toHaveBeenCalledOnce()
      expect(log).toHaveBeenCalledWith('error', 'billing_webhook_rejected', {
        provider: 'stripe',
        rejectedToday: 1,
      })
    })

    it('still raises the report when the count cannot be kept', async () => {
      incr.mockRejectedValue(new Error('redis down'))

      await reportRejectedWebhook('asaas', new WebhookSignatureError(), NOON)

      expect(captureMessage).toHaveBeenCalledWith(
        'Billing webhook rejected: asaas',
        expect.objectContaining({ extra: { rejectedToday: null } }),
      )
    })
  })
})

describe('readRejectedWebhooks', () => {
  beforeEach(() => {
    resetWebhookAlerts()
    vi.resetAllMocks()
    config.redis = { url: 'https://redis.test', token: 'token' }
  })

  it('reads eight days of both providers, newest first, zeros included', async () => {
    mget.mockResolvedValue([3, null, null, '12', ...Array(12).fill(null)])

    const days = await readRejectedWebhooks(NOON)

    expect(mget).toHaveBeenCalledWith(
      'lifedeck/webhook-rejected/stripe/2026-12-05',
      'lifedeck/webhook-rejected/asaas/2026-12-05',
      'lifedeck/webhook-rejected/stripe/2026-12-04',
      'lifedeck/webhook-rejected/asaas/2026-12-04',
      ...Array(12).fill(expect.any(String)),
    )
    expect(days).toHaveLength(16)
    expect(days!.slice(0, 4)).toEqual([
      { day: '2026-12-05', provider: 'stripe', rejected: 3 },
      { day: '2026-12-05', provider: 'asaas', rejected: 0 },
      { day: '2026-12-04', provider: 'stripe', rejected: 0 },
      { day: '2026-12-04', provider: 'asaas', rejected: 12 },
    ])
    expect(days!.at(-1)!.day).toBe('2026-11-28')
  })

  it('says nothing is counting while Redis is not configured', async () => {
    config.redis = { url: undefined, token: undefined }

    expect(await readRejectedWebhooks(NOON)).toBeNull()
    expect(mget).not.toHaveBeenCalled()
  })
})
