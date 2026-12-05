import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const REST_URL = 'https://redis.example.com'
const USER = 'user-1'
const KEY = '["deleteTask","task-1"]'
const EXPIRES = new Date('2026-07-20T12:05:00.000Z')

function reply(result: unknown) {
  return { ok: true, json: async () => [{ result }] }
}

function sentCommands(fetchMock: ReturnType<typeof vi.fn>): unknown[][] {
  return fetchMock.mock.calls.map(
    ([, init]) =>
      (JSON.parse((init as { body: string }).body) as unknown[][])[0]!,
  )
}

async function loadStore() {
  const mod = await import('@/messaging/redis-pending-action-store')
  return mod.createPendingActionStore()
}

describe('createPendingActionStore (redis)', () => {
  beforeEach(() => {
    vi.resetModules()
    process.env.UPSTASH_REDIS_REST_URL = `${REST_URL}/`
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token'
  })

  afterEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    vi.unstubAllGlobals()
  })

  it('saves under a hashed key that expires with the action', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply('OK'))
    vi.stubGlobal('fetch', fetchMock)
    const store = await loadStore()

    await store.save({
      userId: USER,
      key: KEY,
      turnId: 'turn-1',
      expiresAt: EXPIRES,
    })

    const [url] = fetchMock.mock.calls[0]!
    expect(url).toBe(`${REST_URL}/pipeline`)
    const [command, slot, value, mode, at] = sentCommands(fetchMock)[0]!
    expect(command).toBe('SET')
    expect(slot).toMatch(/^lifedeck\/pending-action\/user-1\/[0-9a-f]{64}$/)
    expect(JSON.parse(value as string)).toEqual({
      turnId: 'turn-1',
      expiresAt: EXPIRES.toISOString(),
    })
    expect([mode, at]).toEqual(['PXAT', EXPIRES.getTime()])
  })

  it('reads an action back, or nothing', async () => {
    const stored = JSON.stringify({
      turnId: 'turn-1',
      expiresAt: EXPIRES.toISOString(),
    })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply(stored))
      .mockResolvedValueOnce(reply(null))
    vi.stubGlobal('fetch', fetchMock)
    const store = await loadStore()

    await expect(store.find(USER, KEY)).resolves.toEqual({
      userId: USER,
      key: KEY,
      turnId: 'turn-1',
      expiresAt: EXPIRES,
    })
    await expect(store.find(USER, KEY)).resolves.toBeNull()
    expect(sentCommands(fetchMock)[0]![0]).toBe('GET')
  })

  it('deletes the action', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(1))
    vi.stubGlobal('fetch', fetchMock)
    const store = await loadStore()

    await store.delete(USER, KEY)

    expect(sentCommands(fetchMock)[0]![0]).toBe('DEL')
  })

  it('fails closed when Redis answers with an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500 }),
    )
    const store = await loadStore()

    await expect(store.find(USER, KEY)).rejects.toThrow('status 500')
  })

  it('falls back to memory without Upstash credentials', async () => {
    delete process.env.UPSTASH_REDIS_REST_URL
    expect((await loadStore()).constructor.name).toBe(
      'InMemoryPendingActionStore',
    )
  })
})
