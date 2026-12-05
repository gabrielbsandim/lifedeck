import { Redis } from '@upstash/redis'
import type { HealthProbe, HealthProbeResult } from '@lifedeck/application'

type Pinger = {
  ping(): Promise<unknown>
}

export class RedisHealthProbe implements HealthProbe {
  readonly name = 'cache'

  constructor(private readonly redis: Pinger) {}

  async check(): Promise<HealthProbeResult> {
    await this.redis.ping()
    return { healthy: true }
  }
}

export function createRedisHealthProbe({
  url,
  token,
}: {
  url?: string
  token?: string
}): RedisHealthProbe | null {
  if (!url || !token) {
    return null
  }
  return new RedisHealthProbe(new Redis({ url, token }))
}
