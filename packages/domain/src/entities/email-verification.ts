import { guard } from '@/shared/guard'
import type { EntityId } from '@/shared/id'

// A six-digit code survives a million guesses on average; five keeps the odds
// of guessing one at 1 in 200,000 however many addresses the guesses come from.
export const MAX_CODE_ATTEMPTS = 5

export type EmailVerificationProps = {
  id: EntityId
  userId: EntityId
  codeHash: string
  expiresAt: Date
  createdAt: Date
  failedAttempts: number
}

export class EmailVerification {
  private constructor(private props: EmailVerificationProps) {}

  static create(input: {
    id: EntityId
    userId: EntityId
    codeHash: string
    expiresAt: Date
    createdAt: Date
  }): EmailVerification {
    return new EmailVerification({
      id: input.id,
      userId: input.userId,
      codeHash: guard.notEmpty(input.codeHash, 'Verification code hash'),
      expiresAt: input.expiresAt,
      createdAt: input.createdAt,
      failedAttempts: 0,
    })
  }

  static restore(props: EmailVerificationProps): EmailVerification {
    return new EmailVerification({ ...props })
  }

  get id(): EntityId {
    return this.props.id
  }

  get userId(): EntityId {
    return this.props.userId
  }

  get codeHash(): string {
    return this.props.codeHash
  }

  get failedAttempts(): number {
    return this.props.failedAttempts
  }

  isExpired(now: Date): boolean {
    return now > this.props.expiresAt
  }

  // Dead for good: only a newly issued code resets the count.
  isExhausted(): boolean {
    return this.props.failedAttempts >= MAX_CODE_ATTEMPTS
  }

  recordFailedAttempt(): void {
    this.props.failedAttempts += 1
  }

  toJSON(): EmailVerificationProps {
    return { ...this.props }
  }
}
