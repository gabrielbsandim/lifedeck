import { describe, expect, it, vi } from 'vitest'
import { makePurgeAuditEvents } from '@/use-cases/purge-audit-events'

describe('purgeAuditEvents', () => {
  it('purges what is older than the retention window', async () => {
    const purgeBefore = vi.fn(async (_cutoff: Date) => 4)
    const purge = makePurgeAuditEvents({
      retention: { purgeBefore },
      clock: { now: () => new Date('2026-12-05T12:00:00.000Z') },
      retentionDays: 30,
    })

    await expect(purge()).resolves.toEqual({ purged: 4 })
    expect(purgeBefore).toHaveBeenCalledWith(
      new Date('2026-11-05T12:00:00.000Z'),
    )
  })
})
