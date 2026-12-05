import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_PAIRING_MISSES } from '@lifedeck/application'

const REST_URL = 'https://redis.example.com'
const ADDRESS = '+5511999990000'
const KEY = `lifedeck/pairing-miss/${ADDRESS}`

function reply(...results: unknown[]) {
  return { ok: true, json: async () => results.map(result => ({ result })) }
}

function sentBody(fetchMock: ReturnType<typeof vi.fn>): unknown {
  const [, init] = fetchMock.mock.calls[0]!
  return JSON.parse((init as { body: string }).body)
}

async function loadLimiter() {
  const mod = await import('@/messaging/redis-pairing-guess-limiter')
  return mod.createPairingGuessLimiter()
}

describe('createPairingGuessLimiter (redis)', () => {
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

  it('counts a miss and starts the window only on the first one', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(1, 1))
    vi.stubGlobal('fetch', fetchMock)
    const limiter = await loadLimiter()

    await limiter.recordMiss(ADDRESS)

    expect(fetchMock.mock.calls[0]![0]).toBe(`${REST_URL}/pipeline`)
    expect(sentBody(fetchMock)).toEqual([
      ['INCR', KEY],
      ['EXPIRE', KEY, 600, 'NX'],
    ])
  })

  it.each([
    [null, false],
    [String(MAX_PAIRING_MISSES - 1), false],
    [String(MAX_PAIRING_MISSES), true],
  ])('reads a count of %s as blocked=%s', async (count, blocked) => {
    const fetchMock = vi.fn().mockResolvedValue(reply(count))
    vi.stubGlobal('fetch', fetchMock)
    const limiter = await loadLimiter()

    expect(await limiter.isBlocked(ADDRESS)).toBe(blocked)
    expect(sentBody(fetchMock)).toEqual([['GET', KEY]])
  })

  it('blocks while the counter cannot be read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500 }),
    )
    const limiter = await loadLimiter()

    expect(await limiter.isBlocked(ADDRESS)).toBe(true)
  })

  it('swallows a failed increment', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
    const limiter = await loadLimiter()

    await expect(limiter.recordMiss(ADDRESS)).resolves.toBeUndefined()
  })

  it('falls back to memory when Upstash is not configured', async () => {
    delete process.env.UPSTASH_REDIS_REST_URL
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const limiter = await loadLimiter()
    for (let miss = 0; miss < MAX_PAIRING_MISSES; miss++) {
      await limiter.recordMiss(ADDRESS)
    }

    expect(await limiter.isBlocked(ADDRESS)).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
