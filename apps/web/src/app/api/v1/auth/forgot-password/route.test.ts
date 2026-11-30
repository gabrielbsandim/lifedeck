// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const limiter = vi.hoisted(() => ({ blocked: '' }))
const afterTasks = vi.hoisted(() => ({
  list: [] as Array<() => Promise<void>>,
}))

vi.mock('next/server', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  after: (task: () => Promise<void>) => afterTasks.list.push(task),
}))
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

const requestPasswordReset = vi.fn()
vi.mock('@/server/container', () => ({
  getContainer: () => ({ requestPasswordReset }),
}))

const { POST } = await import('@/app/api/v1/auth/forgot-password/route')

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request('https://app.test/api/v1/auth/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

async function runAfter() {
  await Promise.all(afterTasks.list.splice(0).map(task => task()))
}

beforeEach(() => {
  limiter.blocked = ''
  afterTasks.list.length = 0
  requestPasswordReset.mockReset()
  requestPasswordReset.mockResolvedValue(undefined)
})

describe('POST /api/v1/auth/forgot-password', () => {
  it('answers 200 and sends the code after the response', async () => {
    const response = await post(
      { email: 'Gab@Example.com' },
      { 'accept-language': 'pt-BR' },
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ data: { sent: true } })
    expect(requestPasswordReset).not.toHaveBeenCalled()

    await runAfter()
    expect(requestPasswordReset).toHaveBeenCalledWith(
      { email: 'Gab@Example.com' },
      'pt',
    )
  })

  it('answers the same when the use case fails', async () => {
    requestPasswordReset.mockRejectedValue(new Error('smtp down'))
    const response = await post({ email: 'gab@example.com' })
    expect(response.status).toBe(200)
    await expect(runAfter()).resolves.toBeUndefined()
  })

  it('logs a non Error failure too', async () => {
    requestPasswordReset.mockRejectedValue('boom')
    await post({ email: 'gab@example.com' })
    await expect(runAfter()).resolves.toBeUndefined()
  })

  it('rejects a malformed email with 422', async () => {
    expect((await post({ email: 'nope' })).status).toBe(422)
    expect((await post('not json')).status).toBe(422)
    expect(afterTasks.list).toHaveLength(0)
  })

  it.each(['ip', 'identity'])('answers 429 over the %s limit', async name => {
    limiter.blocked = name
    const response = await post({ email: 'gab@example.com' })
    expect(response.status).toBe(429)
    expect(afterTasks.list).toHaveLength(0)
  })
})
