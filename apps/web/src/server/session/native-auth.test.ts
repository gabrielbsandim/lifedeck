import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
const redis = {
  set: vi.fn((key: string, value: string) => {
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
  challengeOfNativeState,
  claimNativeAuthCode,
  isNativeAuthState,
  isPkceChallenge,
  issueNativeAuthCode,
  nativeAuthRedirect,
  nativeAuthState,
  resetNativeAuthClient,
} = await import('@/server/session/native-auth')

describe('native auth handoff', () => {
  beforeEach(() => {
    store.clear()
    redis.set.mockClear()
    redis.getdel.mockClear()
    resetNativeAuthClient()
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token'
  })

  afterEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    resetNativeAuthClient()
  })

  it('marks and recognizes a native OAuth state', () => {
    const state = nativeAuthState()
    expect(isNativeAuthState(state)).toBe(true)
    expect(isNativeAuthState('plain-uuid')).toBe(false)
    expect(isNativeAuthState(null)).toBe(false)
  })

  it('exchanges a code for the stored token exactly once', async () => {
    const code = await issueNativeAuthCode('jwt-token')
    expect(code).not.toBeNull()
    await expect(claimNativeAuthCode(code as string)).resolves.toBe('jwt-token')
    await expect(claimNativeAuthCode(code as string)).resolves.toBeNull()
  })

  const VERIFIER = 'a-verifier-only-the-app-that-started-it-knows'
  const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url')

  it('carries a challenge in the native state and reads it back', () => {
    const state = nativeAuthState(CHALLENGE)
    expect(isNativeAuthState(state)).toBe(true)
    expect(challengeOfNativeState(state)).toBe(CHALLENGE)
    expect(challengeOfNativeState(nativeAuthState())).toBeNull()
    expect(challengeOfNativeState('id.not-a-challenge.native')).toBeNull()
    expect(isPkceChallenge('short')).toBe(false)
    expect(isPkceChallenge(null)).toBe(false)
  })

  it('redeems a bound code only for the verifier behind its challenge', async () => {
    const code = (await issueNativeAuthCode('jwt-token', CHALLENGE)) as string
    await expect(claimNativeAuthCode(code, VERIFIER)).resolves.toBe('jwt-token')
  })

  it('refuses a bound code without the verifier and spends it', async () => {
    const stolen = (await issueNativeAuthCode('jwt-token', CHALLENGE)) as string
    await expect(claimNativeAuthCode(stolen)).resolves.toBeNull()
    await expect(claimNativeAuthCode(stolen, VERIFIER)).resolves.toBeNull()

    const guessed = (await issueNativeAuthCode(
      'jwt-token',
      CHALLENGE,
    )) as string
    await expect(claimNativeAuthCode(guessed, 'wrong')).resolves.toBeNull()
  })

  it('stores the code with a short expiry', async () => {
    await issueNativeAuthCode('jwt-token')
    expect(redis.set).toHaveBeenCalledWith(
      expect.stringContaining('lifedeck/native-auth/'),
      'jwt-token',
      { ex: 120 },
    )
  })

  it('returns null when Redis is not configured', async () => {
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    resetNativeAuthClient()
    await expect(issueNativeAuthCode('jwt-token')).resolves.toBeNull()
    await expect(claimNativeAuthCode('anything')).resolves.toBeNull()
  })

  it('returns null when Redis throws', async () => {
    redis.set.mockRejectedValueOnce(new Error('down'))
    await expect(issueNativeAuthCode('jwt-token')).resolves.toBeNull()
    redis.getdel.mockRejectedValueOnce(new Error('down'))
    await expect(claimNativeAuthCode('code')).resolves.toBeNull()
  })

  it('builds the app deep link for success and failure', () => {
    expect(nativeAuthRedirect({ code: 'abc' })).toBe('lifedeck://auth?code=abc')
    expect(nativeAuthRedirect({ error: 'denied' })).toBe(
      'lifedeck://auth?error=denied',
    )
    expect(nativeAuthRedirect({})).toBe('lifedeck://auth?error=auth_failed')
  })
})
