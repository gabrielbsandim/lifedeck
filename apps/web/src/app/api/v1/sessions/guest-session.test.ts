// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ForbiddenError } from '@lifedeck/application'

const container = { createGuestUser: vi.fn() }
const checkGuestSessionRateLimit = vi.fn()
const createSessionToken = vi.fn()

vi.mock('@/server/container', () => ({ getContainer: () => container }))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))
vi.mock('@/server/api/rate-limit', () => ({
  checkGuestSessionRateLimit: (key: string) => checkGuestSessionRateLimit(key),
  clientIp: () => '203.0.113.9',
  rateLimitHeaders: () => ({ 'retry-after': '30' }),
}))
vi.mock('@/server/session/session', () => ({
  SESSION_COOKIE: 'session',
  SESSION_TTL_SECONDS: 60,
  createSessionToken: (userId: string, now: Date) =>
    createSessionToken(userId, now),
  sessionCookieOptions: (maxAge: number) => ({ httpOnly: true, maxAge }),
}))

const { POST } = await import('@/app/api/v1/sessions/guest/route')

function start(body: string = JSON.stringify({ displayName: 'Ana' })) {
  return POST(
    new Request('https://lifedeck.test/api/v1/sessions/guest', {
      method: 'POST',
      body,
    }),
  )
}

describe('POST /sessions/guest', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    checkGuestSessionRateLimit.mockResolvedValue({ ok: true })
    container.createGuestUser.mockResolvedValue({ id: 'guest-1' })
    createSessionToken.mockResolvedValue('signed-token')
  })

  it('creates the guest and signs them in by cookie and by body', async () => {
    const response = await start()
    const body = await response.json()

    expect(response.status).toBe(201)
    expect(container.createGuestUser).toHaveBeenCalledWith({
      displayName: 'Ana',
    })
    expect(createSessionToken).toHaveBeenCalledWith('guest-1', expect.any(Date))
    expect(response.headers.get('set-cookie')).toContain('session=signed-token')
    expect(JSON.stringify(body)).toContain('guest-1')
  })

  it('throttles by address before anything is created', async () => {
    checkGuestSessionRateLimit.mockResolvedValue({ ok: false })

    const response = await start()

    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('30')
    expect(checkGuestSessionRateLimit).toHaveBeenCalledWith('guest:203.0.113.9')
    expect(container.createGuestUser).not.toHaveBeenCalled()
  })

  it('maps a refused body and sets no cookie', async () => {
    container.createGuestUser.mockRejectedValue(new ForbiddenError('No.'))

    const response = await start()

    expect(response.status).toBe(403)
    expect(response.headers.get('set-cookie')).toBeNull()
  })
})
