import type { EntityId, UsageEvent } from '@lifedeck/domain'

export interface UsageEventLedger {
  record(event: UsageEvent): Promise<void>
  // Newest first.
  listByUser(userId: EntityId, limit: number): Promise<UsageEvent[]>
}
