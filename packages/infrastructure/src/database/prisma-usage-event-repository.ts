import type { AiOperation, EntityId, UsageEvent } from '@lifedeck/domain'
import type { UsageEventLedger } from '@lifedeck/application'
import type { PrismaClient } from '@prisma/client'
import {
  toDomainUsageEvent,
  toUsageEventRecord,
} from '@/database/usage-event-record'

export class PrismaUsageEventRepository implements UsageEventLedger {
  constructor(private readonly prisma: PrismaClient) {}

  async record(event: UsageEvent): Promise<void> {
    const record = toUsageEventRecord(event)
    await this.prisma.usageEvent.create({
      data: {
        id: record.id,
        userId: record.userId,
        operation: record.operation,
        credits: record.credits,
        createdAt: record.createdAt,
      },
    })
  }

  async listByUser(userId: EntityId, limit: number): Promise<UsageEvent[]> {
    const rows = await this.prisma.usageEvent.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })
    return rows.map(row =>
      toDomainUsageEvent({ ...row, operation: row.operation as AiOperation }),
    )
  }
}
