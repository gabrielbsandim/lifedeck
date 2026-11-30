// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const limiter = vi.hoisted(() => ({ blocked: false }))
const issue = vi.hoisted(() => vi.fn())
const getUser = vi.hoisted(() => vi.fn())

vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))
vi.mock('@/server/api/auth-guard', async () => {
  const { fail } = await import('@/server/api/respond')
  return {
    enforceAuthRateLimit: () =>
      Promise.resolve(
        limiter.blocked ? fail('RATE_LIMITED', 'slow', 429) : null,
      ),
  }
})
vi.mock('@/server/session/guest-claim', () => ({
  issueGuestClaimTicket: issue,
}))
vi.mock('@/server/container', () => ({
  getContainer: () => ({
    getUser,
    sessionsValidFrom: () => Promise.resolve(null),
  }),
}))

const { POST } = await import('@/app/api/v1/auth/guest-claim/route')
const { createSessionToken } = await import('@/server/session/session')

const GUEST_ID = '11111111-1111-4111-8111-111111111111'

async function post(authenticated = true): Promise<Response> {
  const headers: Record<string, string> = {}
  if (authenticated) {
    headers.authorization = `Bearer ${await createSessionToken(GUEST_ID, new Date())}`
  }
  return POST(
    new Request('https://app.test/api/v1/auth/guest-claim', {
      method: 'POST',
      headers,
    }),
  )
}

beforeEach(() => {
  limiter.blocked = false
  issue.mockReset().mockResolvedValue('ticket-1')
  getUser.mockReset().mockResolvedValue({ isGuest: true, email: null })
  process.env.AUTH_SECRET = 'test-secret-that-is-long-enough-for-hs256'
})

describe('POST /api/v1/auth/guest-claim', () => {
  it('issues a ticket for a guest without an email', async () => {
    const response = await post()
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      data: { ticket: 'ticket-1' },
    })
    expect(issue).toHaveBeenCalledWith(GUEST_ID)
  })

  it('answers 401 without a session', async () => {
    const response = await post(false)
    expect(response.status).toBe(401)
    expect(issue).not.toHaveBeenCalled()
  })

  it('refuses a registered account', async () => {
    getUser.mockResolvedValue({ isGuest: false, email: 'a@example.com' })
    const response = await post()
    expect(response.status).toBe(422)
    expect(issue).not.toHaveBeenCalled()
  })

  it('refuses a guest that already has an email', async () => {
    getUser.mockResolvedValue({ isGuest: true, email: 'a@example.com' })
    const response = await post()
    expect(response.status).toBe(422)
  })

  it('answers 429 when rate limited', async () => {
    limiter.blocked = true
    const response = await post()
    expect(response.status).toBe(429)
    expect(issue).not.toHaveBeenCalled()
  })

  it('answers 503 when no ticket can be stored', async () => {
    issue.mockResolvedValue(null)
    const response = await post()
    expect(response.status).toBe(503)
  })

  it('answers 500 on an unexpected failure', async () => {
    getUser.mockRejectedValue(new Error('db down'))
    const response = await post()
    expect(response.status).toBe(500)
  })
})
