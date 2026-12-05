import type {
  AuditAction,
  AuditEvent,
  AuditLog,
  AuditRetention,
  AuditTrail,
} from '@lifedeck/application'
import type { PrismaClient } from '@prisma/client'

export class PrismaAuditLog implements AuditLog, AuditRetention, AuditTrail {
  constructor(private readonly prisma: PrismaClient) {}

  async record(event: AuditEvent): Promise<void> {
    await this.prisma.auditEvent.create({
      data: {
        id: event.id,
        userId: event.userId,
        action: event.action,
        ...(event.metadata ? { metadata: event.metadata } : {}),
        ...(event.requestId ? { requestId: event.requestId } : {}),
        createdAt: event.occurredAt,
      },
    })
  }

  async purgeBefore(cutoff: Date): Promise<number> {
    const { count } = await this.prisma.auditEvent.deleteMany({
      where: { createdAt: { lt: cutoff } },
    })
    return count
  }

  async listByUser(userId: string, limit: number): Promise<AuditEvent[]> {
    const rows = await this.prisma.auditEvent.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })
    return rows.map(row => ({
      id: row.id,
      action: row.action as AuditAction,
      userId: row.userId,
      ...(row.metadata
        ? { metadata: row.metadata as Record<string, string> }
        : {}),
      ...(row.requestId ? { requestId: row.requestId } : {}),
      occurredAt: row.createdAt,
    }))
  }
}
