// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const limit = vi.fn()

vi.mock('@upstash/redis', () => ({
  Redis: class {
    constructor() {}
  },
}))

vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow() {
      return {}
    }
    limit = limit
  },
}))

import {
  checkAssistantRateLimit,
  checkAuthRateLimit,
  checkBookingRequestRateLimit,
  checkBookingSlotsRateLimit,
  checkGenerateRateLimit,
  checkGuestSessionRateLimit,
  checkPublicRateLimit,
  checkRateLimit,
  checkSessionRateLimit,
  checkWhatsappRateLimit,
  clientIp,
  rateLimitHeaders,
} from '@/server/api/rate-limit'

describe('rate limit', () => {
  beforeEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })

  afterEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })

  it('allows every request when Upstash is not configured', async () => {
    const result = await checkRateLimit('apikey:test')
    expect(result.ok).toBe(true)
    expect(result.remaining).toBeGreaterThan(0)
  })

  it('allows auth attempts when Upstash is not configured', async () => {
    const result = await checkAuthRateLimit('sign-in:gab@example.com:1.2.3.4')
    expect(result.ok).toBe(true)
    expect(result.limit).toBe(8)
  })

  it('allows session traffic when Upstash is not configured', async () => {
    const result = await checkSessionRateLimit('user:abc')
    expect(result.ok).toBe(true)
    expect(result.limit).toBe(240)
  })

  it('allows list generation when Upstash is not configured', async () => {
    const result = await checkGenerateRateLimit('generate:abc')
    expect(result.ok).toBe(true)
    expect(result.limit).toBe(6)
  })

  it('allows whatsapp messages when Upstash is not configured', async () => {
    const result = await checkWhatsappRateLimit('whatsapp:5511999990000')
    expect(result.ok).toBe(true)
    expect(result.limit).toBe(10)
  })

  it('allows guest sessions when Upstash is not configured', async () => {
    const result = await checkGuestSessionRateLimit('guest:1.2.3.4')
    expect(result.ok).toBe(true)
    expect(result.limit).toBe(5)
  })

  it('allows assistant chat turns when Upstash is not configured', async () => {
    const result = await checkAssistantRateLimit('assistant:abc')
    expect(result.ok).toBe(true)
    expect(result.limit).toBe(15)
  })

  it('allows public traffic when Upstash is not configured', async () => {
    const result = await checkPublicRateLimit('shared:1.2.3.4')
    expect(result).toEqual({ ok: true, limit: 60, remaining: 60, reset: 0 })
  })

  it('allows booking traffic when Upstash is not configured', async () => {
    expect((await checkBookingSlotsRateLimit('slots:1.2.3.4')).limit).toBe(60)
    expect((await checkBookingRequestRateLimit('book:1.2.3.4')).limit).toBe(5)
  })

  it('prefers the platform x-real-ip over a spoofable x-forwarded-for', () => {
    // Both present: the trusted x-real-ip wins so a forged XFF cannot evade the
    // per-IP bucket.
    expect(
      clientIp(
        new Request('https://lifedeck.app', {
          headers: {
            'x-forwarded-for': '9.9.9.9, 10.0.0.1',
            'x-real-ip': '8.8.8.8',
          },
        }),
      ),
    ).toBe('8.8.8.8')
    // Falls back to the first XFF hop when x-real-ip is absent.
    expect(
      clientIp(
        new Request('https://lifedeck.app', {
          headers: { 'x-forwarded-for': '9.9.9.9, 10.0.0.1' },
        }),
      ),
    ).toBe('9.9.9.9')
    expect(clientIp(new Request('https://lifedeck.app'))).toBe('unknown')
  })

  it('exposes standard rate-limit headers', () => {
    const headers = rateLimitHeaders({
      ok: true,
      limit: 60,
      remaining: 59,
      reset: 1000,
    })
    expect(headers).toMatchObject({
      'x-ratelimit-limit': '60',
      'x-ratelimit-remaining': '59',
      'x-ratelimit-reset': '1000',
    })
  })

  it('never reports a negative remaining count', () => {
    const headers = rateLimitHeaders({
      ok: false,
      limit: 60,
      remaining: -3,
      reset: 1000,
    }) as Record<string, string>
    expect(headers['x-ratelimit-remaining']).toBe('0')
  })

  it('delegates to Upstash when configured', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://upstash.test'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token'
    limit.mockResolvedValue({
      success: false,
      limit: 60,
      remaining: 0,
      reset: 2000,
    })
    vi.resetModules()
    const mod = await import('@/server/api/rate-limit')
    const result = await mod.checkRateLimit('apikey:abc')
    expect(limit).toHaveBeenCalledWith('apikey:abc')
    expect(result).toEqual({ ok: false, limit: 60, remaining: 0, reset: 2000 })
  })

  it('fails open and logs when Upstash errors on an ordinary limiter', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://upstash.test'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token'
    limit.mockRejectedValue(new Error('redis unreachable'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.resetModules()
    const mod = await import('@/server/api/rate-limit')

    const result = await mod.checkAssistantRateLimit('assistant:abc')

    expect(result).toEqual({ ok: true, limit: 15, remaining: 15, reset: 0 })
    expect(errorSpy).toHaveBeenCalledOnce()
    errorSpy.mockRestore()
  })

  it('refuses credential attempts while Upstash is failing', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://upstash.test'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token'
    limit.mockRejectedValue(new Error('redis unreachable'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.resetModules()
    const mod = await import('@/server/api/rate-limit')

    const result = await mod.checkAuthRateLimit('sign-in:gab@example.com')

    expect(result).toEqual({
      ok: false,
      limit: 8,
      remaining: 0,
      reset: 0,
      unavailable: true,
    })
    expect(errorSpy).toHaveBeenCalledOnce()
    errorSpy.mockRestore()
  })

  it('caps checkout and pairing starts at 5 per 10 minutes', async () => {
    const mod = await import('@/server/api/rate-limit')
    expect((await mod.checkCheckoutRateLimit('checkout:abc')).limit).toBe(5)
    expect((await mod.checkPairingRateLimit('pairing:abc')).limit).toBe(5)
  })
})
