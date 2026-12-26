// @vitest-environment node
import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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
const container = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(),
  sessionsValidFrom: vi.fn(),
}))

vi.mock('@upstash/redis', () => ({
  Redis: vi.fn(function () {
    return redis
  }),
}))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))
vi.mock('@/server/container', () => ({ getContainer: () => container }))

const { GET } = await import('@/app/api/v1/auth/google/callback/route')
const { createSessionToken, readSessionToken, SESSION_COOKIE } =
  await import('@/server/session/session')
const { clearSessionValidityCache } =
  await import('@/server/session/session-validity')
const { issueGuestClaimTicket } = await import('@/server/session/guest-claim')
const { resetNativeAuthClient, claimNativeAuthCode } =
  await import('@/server/session/native-auth')

const GUEST_ID = 'guest-82ef'
const GOOGLE_ID = 'google-3c8a'
const STATE = 'state-1'
const NATIVE_STATE = 'state-1.native'

function callback(options: {
  state?: string
  cookie?: string
  authorization?: string
  language?: string
  code?: string | null
}): Promise<Response> {
  const state = options.state ?? STATE
  const code = options.code === undefined ? 'g-code' : options.code
  const query = new URLSearchParams({ state })
  if (code) {
    query.set('code', code)
  }
  const headers: Record<string, string> = {
    cookie: `lifedeck_oauth_state=${state}${options.cookie ? `; ${options.cookie}` : ''}`,
  }
  if (options.authorization) {
    headers.authorization = options.authorization
  }
  if (options.language) {
    headers['accept-language'] = options.language
  }
  return GET(
    new Request(`https://app.test/api/v1/auth/google/callback?${query}`, {
      headers,
    }),
  )
}

function setCookie(response: Response, name: string): string | null {
  const match = new RegExp(`${name}=([^;]*)`).exec(
    response.headers.get('set-cookie') ?? '',
  )
  return match?.[1] ?? null
}

beforeEach(() => {
  store.clear()
  resetNativeAuthClient()
  clearSessionValidityCache()
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
  process.env.UPSTASH_REDIS_REST_TOKEN = 'token'
  process.env.AUTH_SECRET = 'test-secret-that-is-long-enough-for-hs256'
  container.signInWithGoogle.mockReset()
  container.sessionsValidFrom.mockReset().mockResolvedValue(null)
})

describe('GET /api/v1/auth/google/callback on native', () => {
  it('creates the account in the language of the phone browser', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GOOGLE_ID })

    await callback({ state: NATIVE_STATE, language: 'pt-BR,pt;q=0.9' })

    expect(container.signInWithGoogle).toHaveBeenCalledWith(
      'g-code',
      null,
      'pt',
    )
  })

  it('claims the guest named by the ticket cookie', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GUEST_ID })
    const ticket = await issueGuestClaimTicket(GUEST_ID)

    const response = await callback({
      state: NATIVE_STATE,
      cookie: `lifedeck_guest_claim=${ticket}`,
    })

    expect(container.signInWithGoogle).toHaveBeenCalledWith(
      'g-code',
      GUEST_ID,
      'en',
    )
    expect(response.headers.get('location')).toMatch(
      /^lifedeck:\/\/auth\?code=/,
    )
    expect(setCookie(response, 'lifedeck_guest_claim')).toBe('')
  })

  it('hands the app a code for a token of the claimed account', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GUEST_ID })
    const ticket = await issueGuestClaimTicket(GUEST_ID)

    const response = await callback({
      state: NATIVE_STATE,
      cookie: `lifedeck_guest_claim=${ticket}`,
    })

    const code = new URL(response.headers.get('location') ?? '').searchParams
    const token = await claimNativeAuthCode(code.get('code') ?? '')
    expect(await readSessionToken(token ?? '')).toBe(GUEST_ID)
  })

  it('issues a code that only the verifier behind the challenge redeems', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GOOGLE_ID })
    const verifier = 'a-verifier-only-the-app-that-started-it-knows'
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const state = `state-1.${challenge}.native`

    const stolen = await callback({ state })
    const stolenCode = new URL(stolen.headers.get('location') ?? '')
    await expect(
      claimNativeAuthCode(stolenCode.searchParams.get('code') ?? ''),
    ).resolves.toBeNull()

    const own = await callback({ state })
    const ownCode = new URL(own.headers.get('location') ?? '')
    const token = await claimNativeAuthCode(
      ownCode.searchParams.get('code') ?? '',
      verifier,
    )
    expect(await readSessionToken(token ?? '')).toBe(GOOGLE_ID)
  })

  it('spends the ticket so a replay claims nothing', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GOOGLE_ID })
    const ticket = await issueGuestClaimTicket(GUEST_ID)
    const cookie = `lifedeck_guest_claim=${ticket}`

    await callback({ state: NATIVE_STATE, cookie })
    await callback({ state: NATIVE_STATE, cookie })

    expect(container.signInWithGoogle.mock.calls[0]?.[1]).toBe(GUEST_ID)
    expect(container.signInWithGoogle.mock.calls[1]?.[1]).toBeNull()
  })

  it('creates a plain account without a ticket, as old builds do', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GOOGLE_ID })

    const response = await callback({ state: NATIVE_STATE })

    expect(container.signInWithGoogle).toHaveBeenCalledWith(
      'g-code',
      null,
      'en',
    )
    expect(response.headers.get('location')).toMatch(
      /^lifedeck:\/\/auth\?code=/,
    )
  })

  it('prefers the ticket over a session in the same browser', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GUEST_ID })
    const ticket = await issueGuestClaimTicket(GUEST_ID)
    const stray = await createSessionToken('web-guest', new Date())

    await callback({
      state: NATIVE_STATE,
      cookie: `lifedeck_guest_claim=${ticket}; ${SESSION_COOKIE}=${stray}`,
    })

    expect(container.signInWithGoogle).toHaveBeenCalledWith(
      'g-code',
      GUEST_ID,
      'en',
    )
  })

  it('falls back to the session when the ticket is unknown', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GOOGLE_ID })
    const stray = await createSessionToken('web-guest', new Date())

    await callback({
      state: NATIVE_STATE,
      cookie: `lifedeck_guest_claim=3f2504e0-4f89-41d3-9a0c-0305e82c3301; ${SESSION_COOKIE}=${stray}`,
    })

    expect(container.signInWithGoogle).toHaveBeenCalledWith(
      'g-code',
      'web-guest',
      'en',
    )
  })

  it('redirects with an error when no code can be stored', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GOOGLE_ID })
    delete process.env.UPSTASH_REDIS_REST_URL
    resetNativeAuthClient()

    const response = await callback({ state: NATIVE_STATE })

    expect(response.headers.get('location')).toBe(
      'lifedeck://auth?error=auth_failed',
    )
  })

  it('redirects with an error when sign-in throws', async () => {
    container.signInWithGoogle.mockRejectedValue(new Error('boom'))

    const response = await callback({ state: NATIVE_STATE })

    expect(response.headers.get('location')).toBe(
      'lifedeck://auth?error=auth_failed',
    )
  })

  it('rejects a state that does not match the cookie', async () => {
    const request = new Request(
      `https://app.test/api/v1/auth/google/callback?code=c&state=${NATIVE_STATE}`,
      { headers: { cookie: 'lifedeck_oauth_state=other.native' } },
    )
    const response = await GET(request)
    expect(response.headers.get('location')).toBe(
      'lifedeck://auth?error=auth_failed',
    )
    expect(container.signInWithGoogle).not.toHaveBeenCalled()
  })
})

describe('GET /api/v1/auth/google/callback on the web', () => {
  it('claims the guest from the session cookie and sets the new cookie', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GUEST_ID })
    const guestToken = await createSessionToken(GUEST_ID, new Date())

    const response = await callback({
      cookie: `${SESSION_COOKIE}=${guestToken}`,
    })

    expect(container.signInWithGoogle).toHaveBeenCalledWith(
      'g-code',
      GUEST_ID,
      'en',
    )
    expect(response.headers.get('location')).toBe('https://app.test/')
    expect(setCookie(response, SESSION_COOKIE)).toBeTruthy()
  })

  it('ignores a ticket cookie', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GOOGLE_ID })
    const ticket = await issueGuestClaimTicket(GUEST_ID)

    await callback({ cookie: `lifedeck_guest_claim=${ticket}` })

    expect(container.signInWithGoogle).toHaveBeenCalledWith(
      'g-code',
      null,
      'en',
    )
  })

  it('redirects to the error page without a code', async () => {
    const response = await callback({ code: null })
    expect(response.headers.get('location')).toBe(
      'https://app.test/?auth=error',
    )
  })
})

describe('session revocation after a claim', () => {
  it('kills the guest token and keeps the token issued in the same second', async () => {
    container.signInWithGoogle.mockResolvedValue({ id: GUEST_ID })
    const issuedAt = new Date()
    const guestToken = await createSessionToken(
      GUEST_ID,
      new Date(issuedAt.getTime() - 5_000),
    )
    container.sessionsValidFrom
      .mockResolvedValueOnce(null)
      .mockResolvedValue(issuedAt)

    const response = await callback({
      cookie: `${SESSION_COOKIE}=${guestToken}`,
    })
    const fresh = decodeURIComponent(setCookie(response, SESSION_COOKIE) ?? '')

    expect(await readSessionToken(fresh)).toBe(GUEST_ID)
    expect(await readSessionToken(guestToken)).toBeNull()
  })

  it('drops the cached validity so the revocation applies at once', async () => {
    const guestToken = await createSessionToken(
      GUEST_ID,
      new Date(Date.now() - 5_000),
    )
    expect(await readSessionToken(guestToken)).toBe(GUEST_ID)

    container.signInWithGoogle.mockResolvedValue({ id: GUEST_ID })
    container.sessionsValidFrom.mockResolvedValue(new Date())
    await callback({ cookie: `${SESSION_COOKIE}=${guestToken}` })

    expect(await readSessionToken(guestToken)).toBeNull()
  })
})
