// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ForbiddenError, NotFoundError } from '@lifedeck/application'
import { fail, ok } from '@/server/api/respond'
import { currentRequestId } from '@/server/api/request-context'
import { route } from '@/server/api/route'

const requireScope = vi.fn()
const requireFeature = vi.fn()
const requireEntitlement = vi.fn()
const getUserIdFromRequest = vi.fn()
const recordRefusal = vi.fn()

vi.mock('@/server/api/authenticate', () => ({
  requireScope: (...args: unknown[]) => requireScope(...args),
}))
vi.mock('@/server/api/entitlement-guard', () => ({
  requireFeature: (...args: unknown[]) => requireFeature(...args),
  requireEntitlement: (...args: unknown[]) => requireEntitlement(...args),
}))
vi.mock('@/server/api/audit-trail', () => ({
  recordRefusal: (...args: unknown[]) => recordRefusal(...args),
}))
vi.mock('@/server/session/session', () => ({
  getUserIdFromRequest: (...args: unknown[]) => getUserIdFromRequest(...args),
}))

const request = new Request('https://lifedeck.test/api/v1/thing', {
  headers: { 'x-request-id': 'req-1' },
})
const run = vi.fn(async (userId: string) => ok({ userId }))

describe('route', () => {
  beforeEach(() => {
    requireFeature.mockReturnValue(null)
    requireScope.mockResolvedValue({ userId: 'user-1' })
    requireEntitlement.mockResolvedValue(null)
    getUserIdFromRequest.mockResolvedValue('user-1')
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('runs the handler for a caller that passes every guard', async () => {
    const response = await route(
      request,
      { feature: 'booking', auth: 'booking:read', entitlement: 'booking' },
      run,
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      data: { userId: 'user-1' },
    })
    expect(requireFeature).toHaveBeenCalledWith('booking')
    expect(requireScope).toHaveBeenCalledWith(request, 'booking:read')
    expect(requireEntitlement).toHaveBeenCalledWith('user-1', 'booking')
  })

  it('answers a disabled feature before reading who is calling', async () => {
    requireFeature.mockReturnValue(fail('NOT_FOUND', 'Not found.', 404))

    const response = await route(
      request,
      { feature: 'booking', auth: 'booking:read' },
      run,
    )

    expect(response.status).toBe(404)
    expect(requireScope).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
  })

  it('returns the refusal of the scope check as it is', async () => {
    requireScope.mockResolvedValue(fail('FORBIDDEN', 'Missing scope.', 403))

    const response = await route(request, { auth: 'tasks:write' }, run)

    expect(response.status).toBe(403)
    expect(requireEntitlement).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
  })

  it('refuses a plan without the entitlement', async () => {
    requireEntitlement.mockResolvedValue(fail('FORBIDDEN', 'Not in plan.', 403))

    const response = await route(
      request,
      { auth: 'booking:read', entitlement: 'booking' },
      run,
    )

    expect(response.status).toBe(403)
    expect(run).not.toHaveBeenCalled()
  })

  it('accepts only a session when asked to, and never an API key', async () => {
    const response = await route(request, { auth: 'session' }, run)

    expect(response.status).toBe(200)
    expect(getUserIdFromRequest).toHaveBeenCalledWith(request)
    expect(requireScope).not.toHaveBeenCalled()
    expect(requireFeature).not.toHaveBeenCalled()
    expect(requireEntitlement).not.toHaveBeenCalled()
  })

  it('answers 401 without a session', async () => {
    getUserIdFromRequest.mockResolvedValue(null)

    const response = await route(request, { auth: 'session' }, run)

    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
    })
    expect(run).not.toHaveBeenCalled()
  })

  it('maps an error thrown by the handler or by a guard', async () => {
    const missing = await route(request, { auth: 'session' }, async () => {
      throw new NotFoundError('Task')
    })
    requireScope.mockRejectedValue(new NotFoundError('User'))
    const guardFailed = await route(request, { auth: 'tasks:read' }, run)

    expect(missing.status).toBe(404)
    expect(guardFailed.status).toBe(404)
  })

  it('audits a handler that refuses the caller, and nothing else', async () => {
    const refused = await route(request, { auth: 'tasks:read' }, async () => {
      throw new ForbiddenError('Not your list.')
    })

    expect(refused.status).toBe(403)
    expect(recordRefusal).toHaveBeenCalledTimes(1)
    expect(recordRefusal).toHaveBeenCalledWith(
      'access.denied',
      request,
      'user-1',
    )

    await route(request, { auth: 'tasks:read' }, async () => {
      throw new NotFoundError('Task')
    })
    await route(request, { auth: 'tasks:read' }, run)
    expect(recordRefusal).toHaveBeenCalledTimes(1)
  })

  it('runs the handler inside the request context', async () => {
    let seen: string | undefined

    await route(request, { auth: 'session' }, async () => {
      seen = currentRequestId()
      return ok(null)
    })

    expect(seen).toBe('req-1')
  })
})
