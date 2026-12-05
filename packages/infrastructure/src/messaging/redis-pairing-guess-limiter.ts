import {
  InMemoryPairingGuessLimiter,
  MAX_PAIRING_MISSES,
  type PairingGuessLimiter,
} from '@lifedeck/application'
import { httpFetch } from '@/http/http-fetch'
import { upstashEndpoint, type UpstashConfig } from '@/config/upstash'

// Matches the lifetime of a pairing code, so a blocked sender is free again by
// the time a fresh code could be issued.
const WINDOW_SECONDS = 10 * 60

type PipelineResult = Array<{ result?: unknown; error?: string }>

class RedisPairingGuessLimiter implements PairingGuessLimiter {
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private key(address: string): string {
    return `lifedeck/pairing-miss/${address}`
  }

  private async pipeline(commands: unknown[][]): Promise<PipelineResult> {
    const response = await httpFetch(`${this.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
    })
    if (!response.ok) {
      throw new Error(`Upstash pipeline failed with status ${response.status}`)
    }
    return (await response.json()) as PipelineResult
  }

  async isBlocked(address: string): Promise<boolean> {
    try {
      const [entry] = await this.pipeline([['GET', this.key(address)]])
      return Number(entry?.result ?? 0) >= MAX_PAIRING_MISSES
    } catch {
      // Fail closed: with the counter unreadable, every guess would be free.
      return true
    }
  }

  async recordMiss(address: string): Promise<void> {
    const key = this.key(address)
    try {
      await this.pipeline([
        ['INCR', key],
        ['EXPIRE', key, WINDOW_SECONDS, 'NX'],
      ])
    } catch {
      // The next read fails closed, so a lost increment gives nothing away.
    }
  }
}

export function createPairingGuessLimiter(
  redis: UpstashConfig,
): PairingGuessLimiter {
  const endpoint = upstashEndpoint(redis)
  if (!endpoint) {
    return new InMemoryPairingGuessLimiter()
  }
  return new RedisPairingGuessLimiter(endpoint.url, endpoint.token)
}
