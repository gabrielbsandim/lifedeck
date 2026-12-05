export const AUDIT_ACTIONS = [
  'auth.signed_in',
  'auth.sign_in_failed',
  'auth.password_changed',
  'auth.password_change_failed',
  'auth.password_reset',
  'api_key.created',
  'api_key.revoked',
  'api_key.rejected',
  'access.denied',
  'account.data_exported',
  'account.deleted',
  'calendar.connected',
  'video.connected',
] as const

export type AuditAction = (typeof AUDIT_ACTIONS)[number]

export type AuditEvent = {
  id: string
  action: AuditAction
  userId: string | null
  // Identifiers and enum values only. Never a secret, an email or free text.
  metadata?: Record<string, string>
  requestId?: string
  occurredAt: Date
}

export interface AuditLog {
  record(event: AuditEvent): Promise<void>
}

export interface AuditRetention {
  purgeBefore(cutoff: Date): Promise<number>
}

export interface AuditTrail {
  // Newest first.
  listByUser(userId: string, limit: number): Promise<AuditEvent[]>
}
