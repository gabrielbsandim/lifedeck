import { afterEach, describe, expect, it, vi } from 'vitest'
import { createProactiveSendGuard } from '@/usage/redis-proactive-send-guard'

const REDIS = { url: 'https://redis.test/', token: 'token' }

function stubFetch(response: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const counted = (count: unknown) => ({
  ok: true,
  json: async () => [{ result: count }, { result: 1 }],
})

describe('createProactiveSendGuard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('counts a send against the user and the day, with a key that expires', async () => {
    const fetchMock = stubFetch(counted(1))

    await createProactiveSendGuard(REDIS, 3).tryConsume('user-1', '2026-12-05')

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://redis.test/pipeline')
    expect(init.headers.Authorization).toBe('Bearer token')
    expect(JSON.parse(init.body)).toEqual([
      ['INCR', 'lifedeck/proactive/user-1/2026-12-05'],
      ['EXPIRE', 'lifedeck/proactive/user-1/2026-12-05', 172_800],
    ])
  })

  it.each([
    [3, true],
    [4, false],
  ])(
    'answers a count of %i under a cap of 3 with %s',
    async (count, allowed) => {
      stubFetch(counted(count))

      expect(
        await createProactiveSendGuard(REDIS, 3).tryConsume('u', 'd'),
      ).toBe(allowed)
    },
  )

  it.each([
    ['Redis answered an error', { ok: false }],
    ['the count is unreadable', counted('nope')],
  ])('lets the send through when %s', async (_, response) => {
    stubFetch(response)

    expect(await createProactiveSendGuard(REDIS, 0).tryConsume('u', 'd')).toBe(
      true,
    )
  })

  it('allows every send and calls nothing without Redis', async () => {
    const fetchMock = stubFetch(counted(99))

    expect(await createProactiveSendGuard({}, 1).tryConsume('u', 'd')).toBe(
      true,
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
