// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ValidationError } from '@lifedeck/domain'

const limiter = vi.hoisted(() => ({ blocked: '' }))

vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))
vi.mock('@/server/api/auth-guard', async () => {
  const { fail } = await import('@/server/api/respond')
  const answer = (name: string) =>
    Promise.resolve(
      limiter.blocked === name ? fail('RATE_LIMITED', 'slow', 429) : null,
    )
  return {
    enforceAuthRateLimit: () => answer('ip'),
    enforceIdentityRateLimit: () => answer('identity'),
  }
})

const USER_ID = '11111111-1111-4111-8111-111111111111'
const confirmPasswordReset = vi.fn()
vi.mock('@/server/container', () => ({
  getContainer: () => ({
    confirmPasswordReset,
    sessionsValidFrom: () => Promise.resolve(null),
  }),
}))

const { POST } = await import('@/app/api/v1/auth/reset-password/route')
const { readSessionToken, SESSION_COOKIE } = await import(
  '@/server/session/session'
)

const BODY = {
  email: 'gab@example.com',
  code: '123456',
  newPassword: 'brandnewpass',
}

function post(body: unknown) {
  return POST(
    new Request('https://app.test/api/v1/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

beforeEach(() => {
  limiter.blocked = ''
  process.env.AUTH_SECRET = 'test-secret-that-is-long-enough-for-hs256'
  confirmPasswordReset.mockReset()
  confirmPasswordReset.mockResolvedValue({ id: USER_ID, email: BODY.email })
})

describe('POST /api/v1/auth/reset-password', () => {
  it('signs in with the cookie and the JSON session', async () => {
    const response = await post(BODY)
    expect(response.status).toBe(200)
    const payload = (await response.json()) as {
      data: { id: string }
      token: string
    }
    expect(payload.data.id).toBe(USER_ID)
    expect(await readSessionToken(payload.token)).toBe(USER_ID)
    expect(response.headers.get('set-cookie')).toContain(
      `${SESSION_COOKIE}=${payload.token}`,
    )
    expect(confirmPasswordReset).toHaveBeenCalledWith(BODY)
  })

  it('answers 422 with the use case message and sets no session', async () => {
    confirmPasswordReset.mockRejectedValue(
      new ValidationError('This reset code is invalid or has expired.'),
    )
    const response = await post(BODY)
    expect(response.status).toBe(422)
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('copes with a body that is not JSON or has no email', async () => {
    confirmPasswordReset.mockRejectedValue(new ValidationError('invalid'))
    expect((await post('not json')).status).toBe(422)
    expect((await post({ email: 5 })).status).toBe(422)
  })

  it.each(['ip', 'identity'])('answers 429 over the %s limit', async name => {
    limiter.blocked = name
    const response = await post(BODY)
    expect(response.status).toBe(429)
    expect(confirmPasswordReset).not.toHaveBeenCalled()
  })
})
