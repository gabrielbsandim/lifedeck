// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'
import { NotFoundError } from '@lifedeck/application'

const container = {
  requestEmailVerification: vi.fn(),
  registerWithEmail: vi.fn(),
  verifyEmail: vi.fn(),
}
const getUserIdFromRequest = vi.fn()
const enforceAuthRateLimit = vi.fn()

vi.mock('@/server/container', () => ({ getContainer: () => container }))
vi.mock('@/server/session/session', () => ({
  getUserIdFromRequest: (request: Request) => getUserIdFromRequest(request),
}))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))
vi.mock('@/server/api/auth-guard', () => ({
  enforceAuthRateLimit: (request: Request, action: string, userId: string) =>
    enforceAuthRateLimit(request, action, userId),
}))

const resend = await import('@/app/api/v1/auth/resend-code/route')
const verify = await import('@/app/api/v1/auth/verify/route')
const register = await import('@/app/api/v1/auth/register/route')

const ORIGIN = 'https://lifedeck.test/api/v1/auth'
const BODY = { code: '123456' }

type Case = {
  name: string
  handler: (request: Request) => Promise<Response>
  path: string
  action: string
  calls: keyof typeof container
  with: unknown[]
}

const cases: Case[] = [
  {
    name: 'resend code',
    handler: resend.POST,
    path: '/resend-code',
    action: 'resend-code',
    calls: 'requestEmailVerification',
    with: ['user-1', 'pt'],
  },
  {
    name: 'verify email',
    handler: verify.POST,
    path: '/verify',
    action: 'verify',
    calls: 'verifyEmail',
    with: ['user-1', BODY],
  },
  {
    name: 'register with email',
    handler: register.POST,
    path: '/register',
    action: 'register',
    calls: 'registerWithEmail',
    with: ['user-1', BODY, 'pt'],
  },
]

function send(path: string, body: string = JSON.stringify(BODY)): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'accept-language': 'pt-BR' },
    body,
  })
}

describe('auth routes that need a session', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    getUserIdFromRequest.mockResolvedValue('user-1')
    enforceAuthRateLimit.mockResolvedValue(null)
  })

  it.each(cases)('$name runs for the signed-in user', async each => {
    const response = await each.handler(send(each.path))

    expect(response.status).toBe(200)
    expect(container[each.calls]).toHaveBeenCalledWith(...each.with)
    expect(enforceAuthRateLimit).toHaveBeenCalledWith(
      expect.any(Request),
      each.action,
      'user-1',
    )
  })

  it.each(cases)('$name answers 401 to an anonymous caller', async each => {
    getUserIdFromRequest.mockResolvedValue(null)

    const response = await each.handler(send(each.path))

    expect(response.status).toBe(401)
    expect(enforceAuthRateLimit).not.toHaveBeenCalled()
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it.each(cases)('$name answers 429 to a throttled caller', async each => {
    enforceAuthRateLimit.mockResolvedValue(
      NextResponse.json({ error: { code: 'RATE_LIMITED' } }, { status: 429 }),
    )

    const response = await each.handler(send(each.path))

    expect(response.status).toBe(429)
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it.each(cases)('$name maps a use case failure', async each => {
    container[each.calls].mockRejectedValue(new NotFoundError('Missing.'))

    const response = await each.handler(send(each.path))

    expect(response.status).toBe(404)
  })

  it('answers 400 to a verification body that is not JSON', async () => {
    const response = await verify.POST(send('/verify', '{not json'))

    expect(response.status).toBe(400)
    expect(container.verifyEmail).not.toHaveBeenCalled()
  })
})
