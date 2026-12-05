import type { EntityId, UsageEvent } from '@lifedeck/domain'
import type { UsageEventLedger } from '@/ports/usage-event-ledger'

export class InMemoryUsageEventLedger implements UsageEventLedger {
  readonly events: UsageEvent[] = []

  async record(event: UsageEvent): Promise<void> {
    this.events.push(event)
  }

  async listByUser(userId: EntityId, limit: number): Promise<UsageEvent[]> {
    return this.events
      .filter(event => event.userId === userId)
      .reverse()
      .slice(0, limit)
  }
}
