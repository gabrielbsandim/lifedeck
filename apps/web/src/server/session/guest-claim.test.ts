// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
const redis = {
  set: vi.fn<
    (key: string, value: string, options: { ex: number }) => Promise<string>
  >((key, value) => {
    store.set(key, value)
    return Promise.resolve('OK')
  }),
  getdel: vi.fn((key: string) => {
    const value = store.get(key) ?? null
    store.delete(key)
    return Promise.resolve(value)
  }),
}

vi.mock('@upstash/redis', () => ({
  Redis: vi.fn(function () {
    return redis
  }),
}))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))

const {
  GUEST_CLAIM_COOKIE,
  isGuestClaimTicket,
  issueGuestClaimTicket,
  parseGuestClaimCookie,
  redeemGuestClaimTicket,
} = await import('@/server/session/guest-claim')
const { resetNativeAuthClient } = await import('@/server/session/native-auth')

const TICKET = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'

describe('guest claim ticket', () => {
  beforeEach(() => {
    store.clear()
    redis.set.mockClear()
    resetNativeAuthClient()
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token'
  })

  afterEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    resetNativeAuthClient()
  })

  it('resolves to the guest id exactly once', async () => {
    const ticket = await issueGuestClaimTicket('guest-1')
    expect(ticket).not.toBeNull()
    await expect(redeemGuestClaimTicket(ticket as string)).resolves.toBe(
      'guest-1',
    )
    await expect(redeemGuestClaimTicket(ticket as string)).resolves.toBeNull()
  })

  it('expires after ten minutes', async () => {
    await issueGuestClaimTicket('guest-1')
    expect(redis.set.mock.calls[0]?.[2]).toEqual({ ex: 600 })
  })

  it('never resolves a ticket that was not issued', async () => {
    await expect(redeemGuestClaimTicket(TICKET)).resolves.toBeNull()
  })

  it('issues nothing without Redis', async () => {
    delete process.env.UPSTASH_REDIS_REST_URL
    resetNativeAuthClient()
    await expect(issueGuestClaimTicket('guest-1')).resolves.toBeNull()
  })

  it('accepts only uuid shaped tickets', () => {
    expect(isGuestClaimTicket(TICKET)).toBe(true)
    expect(isGuestClaimTicket('not-a-ticket')).toBe(false)
    expect(isGuestClaimTicket('../other/key')).toBe(false)
    expect(isGuestClaimTicket(null)).toBe(false)
  })

  it('reads the ticket cookie among others', () => {
    const request = new Request('https://app.test/', {
      headers: { cookie: `a=1; ${GUEST_CLAIM_COOKIE}=${TICKET}; b=2` },
    })
    expect(parseGuestClaimCookie(request)).toBe(TICKET)
  })

  it('reads nothing when the cookie is absent', () => {
    expect(parseGuestClaimCookie(new Request('https://app.test/'))).toBeNull()
    const other = new Request('https://app.test/', {
      headers: { cookie: 'a=1' },
    })
    expect(parseGuestClaimCookie(other)).toBeNull()
  })
})
