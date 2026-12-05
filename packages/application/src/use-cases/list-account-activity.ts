import type { AuditAction, AuditTrail } from '@/ports/audit-log'

export const ACCOUNT_ACTIVITY_LIMIT = 50

// What happened and when. The metadata stays out: it holds internal ids that
// mean nothing to the person reading the list.
export type AccountActivityView = {
  id: string
  action: AuditAction
  occurredAt: string
}

type Dependencies = {
  auditTrail: AuditTrail
}

export function makeListAccountActivity({ auditTrail }: Dependencies) {
  return async function listAccountActivity(
    userId: string,
  ): Promise<AccountActivityView[]> {
    const events = await auditTrail.listByUser(userId, ACCOUNT_ACTIVITY_LIMIT)
    return events.map(event => ({
      id: event.id,
      action: event.action,
      occurredAt: event.occurredAt.toISOString(),
    }))
  }
}
