// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NotFoundError } from '@lifedeck/application'

const container = {
  listApiKeys: vi.fn(),
  createApiKey: vi.fn(),
  revokeApiKey: vi.fn(),
  authenticateApiKey: vi.fn(),
}
const getUserIdFromRequest = vi.fn()

vi.mock('@/server/container', () => ({ getContainer: () => container }))
vi.mock('@/server/session/session', () => ({
  getUserIdFromRequest: (request: Request) => getUserIdFromRequest(request),
}))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))

const keys = await import('@/app/api/v1/api-keys/route')
const key = await import('@/app/api/v1/api-keys/[id]/route')

const URL = 'https://lifedeck.test/api/v1/api-keys'

function send(method: string, init: RequestInit = {}): Request {
  return new Request(URL, { method, ...init })
}

const withId = (id: string) => ({ params: Promise.resolve({ id }) })

describe('API key routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserIdFromRequest.mockResolvedValue('user-1')
  })

  it('lists the keys of the signed-in user', async () => {
    container.listApiKeys.mockResolvedValue([{ id: 'key-1' }])

    const response = await keys.GET(send('GET'))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ data: [{ id: 'key-1' }] })
    expect(container.listApiKeys).toHaveBeenCalledWith('user-1')
  })

  it('creates a key from the body and answers 201', async () => {
    container.createApiKey.mockResolvedValue({ id: 'key-1', secret: 's' })

    const response = await keys.POST(
      send('POST', { body: JSON.stringify({ name: 'ci' }) }),
    )

    expect(response.status).toBe(201)
    await expect(response.json()).resolves.toEqual({
      data: { id: 'key-1', secret: 's' },
    })
    expect(container.createApiKey).toHaveBeenCalledWith('user-1', {
      name: 'ci',
    })
  })

  it('answers 400 to a body that is not JSON', async () => {
    const response = await keys.POST(send('POST', { body: '{not json' }))

    expect(response.status).toBe(400)
    expect(container.createApiKey).not.toHaveBeenCalled()
  })

  it('revokes a key by id', async () => {
    const response = await key.DELETE(send('DELETE'), withId('key-1'))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ data: { revoked: true } })
    expect(container.revokeApiKey).toHaveBeenCalledWith('user-1', 'key-1')
  })

  it('maps a key that is not the caller’s to 404', async () => {
    container.revokeApiKey.mockRejectedValue(new NotFoundError('API key'))

    const response = await key.DELETE(send('DELETE'), withId('other'))

    expect(response.status).toBe(404)
  })

  it.each([
    ['GET', () => keys.GET(send('GET'))],
    ['POST', () => keys.POST(send('POST', { body: '{}' }))],
    ['DELETE', () => key.DELETE(send('DELETE'), withId('key-1'))],
  ])('answers 401 to %s without a session', async (_method, call) => {
    getUserIdFromRequest.mockResolvedValue(null)

    const response = await call()

    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
    })
  })

  it('never accepts an API key in place of a session', async () => {
    getUserIdFromRequest.mockResolvedValue(null)
    container.authenticateApiKey.mockResolvedValue({
      keyId: 'key-1',
      userId: 'user-1',
      scopes: ['tasks:read'],
    })

    const response = await keys.POST(
      send('POST', {
        headers: { authorization: 'Bearer tk_live_abc' },
        body: JSON.stringify({ name: 'escalate' }),
      }),
    )

    expect(response.status).toBe(401)
    expect(container.authenticateApiKey).not.toHaveBeenCalled()
    expect(container.createApiKey).not.toHaveBeenCalled()
  })
})
