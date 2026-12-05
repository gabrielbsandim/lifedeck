import { EmailVerification, asEntityId } from '@lifedeck/domain'

export type EmailVerificationRecord = {
  id: string
  userId: string
  codeHash: string
  expiresAt: Date
  createdAt: Date
  failedAttempts: number
}

export function toDomainEmailVerification(
  record: EmailVerificationRecord,
): EmailVerification {
  return EmailVerification.restore({
    id: asEntityId(record.id),
    userId: asEntityId(record.userId),
    codeHash: record.codeHash,
    expiresAt: record.expiresAt,
    createdAt: record.createdAt,
    failedAttempts: record.failedAttempts,
  })
}

export function toEmailVerificationRecord(
  verification: EmailVerification,
): EmailVerificationRecord {
  const props = verification.toJSON()
  return {
    id: props.id,
    userId: props.userId,
    codeHash: props.codeHash,
    expiresAt: props.expiresAt,
    createdAt: props.createdAt,
    failedAttempts: props.failedAttempts,
  }
}
