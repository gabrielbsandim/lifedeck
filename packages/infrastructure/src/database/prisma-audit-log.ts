import type { AuditEvent, AuditLog } from '@lifedeck/application'
import type { PrismaClient } from '@prisma/client'

export class PrismaAuditLog implements AuditLog {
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
}
