import { createHash } from 'node:crypto'
import {
  InMemoryPendingActionStore,
  type PendingAction,
  type PendingActionStore,
} from '@lifedeck/application'
import { httpFetch } from '@/http/http-fetch'
import { upstashEndpoint, type UpstashConfig } from '@/config/upstash'

type PipelineResult = Array<{ result?: unknown; error?: string }>

type StoredAction = { turnId: string; expiresAt: string }

// Errors are not swallowed here, unlike the turn lock: without the store the
// destructive tools fail, and that is the safe side for a confirmation.
class RedisPendingActionStore implements PendingActionStore {
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private slot(userId: string, key: string): string {
    const digest = createHash('sha256').update(key).digest('hex')
    return `lifedeck/pending-action/${userId}/${digest}`
  }

  private async command(args: unknown[]): Promise<unknown> {
    const response = await httpFetch(`${this.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([args]),
    })
    if (!response.ok) {
      throw new Error(`Upstash pipeline failed with status ${response.status}`)
    }
    const [entry] = (await response.json()) as PipelineResult
    return entry?.result
  }

  async find(userId: string, key: string): Promise<PendingAction | null> {
    const raw = await this.command(['GET', this.slot(userId, key)])
    if (typeof raw !== 'string') {
      return null
    }
    const stored = JSON.parse(raw) as StoredAction
    return {
      userId,
      key,
      turnId: stored.turnId,
      expiresAt: new Date(stored.expiresAt),
    }
  }

  async save(action: PendingAction): Promise<void> {
    const stored: StoredAction = {
      turnId: action.turnId,
      expiresAt: action.expiresAt.toISOString(),
    }
    await this.command([
      'SET',
      this.slot(action.userId, action.key),
      JSON.stringify(stored),
      'PXAT',
      action.expiresAt.getTime(),
    ])
  }

  async delete(userId: string, key: string): Promise<void> {
    await this.command(['DEL', this.slot(userId, key)])
  }
}

export function createPendingActionStore(
  redis: UpstashConfig,
): PendingActionStore {
  const endpoint = upstashEndpoint(redis)
  if (!endpoint) {
    return new InMemoryPendingActionStore()
  }
  return new RedisPendingActionStore(endpoint.url, endpoint.token)
}
