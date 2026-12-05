// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const limiter = vi.hoisted(() => ({
  blocked: '',
  identityKeys: [] as string[],
}))

vi.mock('@/server/api/auth-guard', async () => {
  const { fail } = await import('@/server/api/respond')
  const answer = (name: string) =>
    Promise.resolve(
      limiter.blocked === name ? fail('RATE_LIMITED', 'slow', 429) : null,
    )
  return {
    enforceAuthRateLimit: () => answer('ip'),
    enforceIdentityRateLimit: (scope: string, identity: string) => {
      limiter.identityKeys.push(`${scope}:${identity}`)
      return answer('identity')
    },
  }
})
vi.mock('@/server/session/session', () => ({
  SESSION_COOKIE: 'session',
  SESSION_TTL_SECONDS: 60,
  createSessionToken: async () => 'token',
  sessionCookieOptions: () => ({}),
}))

const signInWithEmail = vi.fn()
vi.mock('@/server/container', () => ({
  getContainer: () => ({ signInWithEmail }),
}))

const { POST } = await import('@/app/api/v1/auth/sign-in/route')

function post(body: unknown) {
  return POST(
    new Request('https://app.test/api/v1/auth/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
}

beforeEach(() => {
  limiter.blocked = ''
  limiter.identityKeys.length = 0
  signInWithEmail.mockReset()
  signInWithEmail.mockResolvedValue({ id: 'user-1' })
})

describe('POST /api/v1/auth/sign-in', () => {
  it('signs in and counts the attempt against the account, whatever the IP', async () => {
    const response = await post({ email: ' Gab@Example.com ', password: 'x' })

    expect(response.status).toBe(200)
    expect(limiter.identityKeys).toEqual(['sign-in-account:gab@example.com'])
  })

  it('refuses before checking the password when the account budget is spent', async () => {
    limiter.blocked = 'identity'

    const response = await post({ email: 'gab@example.com', password: 'x' })

    expect(response.status).toBe(429)
    expect(signInWithEmail).not.toHaveBeenCalled()
  })

  it('refuses when the per-IP budget is spent', async () => {
    limiter.blocked = 'ip'

    const response = await post({ email: 'gab@example.com', password: 'x' })

    expect(response.status).toBe(429)
    expect(limiter.identityKeys).toEqual([])
  })

  it('keeps a body with no email out of the shared account bucket', async () => {
    await post({ password: 'x' })

    expect(limiter.identityKeys).toEqual([])
  })
})
