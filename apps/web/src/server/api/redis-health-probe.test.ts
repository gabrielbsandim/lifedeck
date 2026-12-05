import { describe, expect, it } from 'vitest'
import {
  RedisHealthProbe,
  createRedisHealthProbe,
} from '@/server/api/redis-health-probe'

describe('RedisHealthProbe', () => {
  it('reports healthy when the ping succeeds', async () => {
    const probe = new RedisHealthProbe({ ping: async () => 'PONG' })
    expect(probe.name).toBe('cache')
    await expect(probe.check()).resolves.toEqual({ healthy: true })
  })
})

describe('createRedisHealthProbe', () => {
  it('returns null when Upstash is not configured', () => {
    expect(createRedisHealthProbe({})).toBeNull()
  })

  it('returns a probe when Upstash is configured', () => {
    expect(
      createRedisHealthProbe({
        url: 'https://example.upstash.io',
        token: 'token',
      }),
    ).toBeInstanceOf(RedisHealthProbe)
  })
})
