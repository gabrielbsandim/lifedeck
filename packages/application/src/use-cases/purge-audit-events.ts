import type { AuditRetention } from '@/ports/audit-log'
import type { Clock } from '@/ports/clock'

type Dependencies = {
  retention: AuditRetention
  clock: Clock
  retentionDays: number
}

const DAY_MS = 24 * 60 * 60 * 1000

export function makePurgeAuditEvents({
  retention,
  clock,
  retentionDays,
}: Dependencies) {
  return async (): Promise<{ purged: number }> => {
    const cutoff = new Date(clock.now().getTime() - retentionDays * DAY_MS)
    return { purged: await retention.purgeBefore(cutoff) }
  }
}
