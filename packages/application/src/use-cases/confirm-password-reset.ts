import { ValidationError, asEntityId } from '@lifedeck/domain'
import { confirmPasswordResetSchema, type UserView } from '@/dtos/user-dto'
import { toUserView } from '@/mappers/user-mapper'
import type { Clock } from '@/ports/clock'
import type { EmailVerificationRepository } from '@/ports/email-verification-repository'
import type { PasswordHasher } from '@/ports/password-hasher'
import type { SessionRevocationStore } from '@/ports/session-revocation-store'
import type { UserRepository } from '@/ports/user-repository'

type Dependencies = {
  users: UserRepository
  emailVerifications: EmailVerificationRepository
  hasher: PasswordHasher
  sessions: SessionRevocationStore
  clock: Clock
}

function invalidCode(): ValidationError {
  return new ValidationError('This reset code is invalid or has expired.')
}

export function makeConfirmPasswordReset({
  users,
  emailVerifications,
  hasher,
  sessions,
  clock,
}: Dependencies) {
  return async function confirmPasswordReset(
    input: unknown,
  ): Promise<UserView> {
    const { email, code, newPassword } = confirmPasswordResetSchema.parse(input)

    const user = await users.findByEmail(email.trim().toLowerCase())
    if (!user || user.isGuest) {
      throw invalidCode()
    }
    const pending = await emailVerifications.findByUserId(asEntityId(user.id))
    if (!pending || pending.isExpired(clock.now()) || pending.isExhausted()) {
      throw invalidCode()
    }
    if (!(await hasher.verify(code, pending.codeHash))) {
      pending.recordFailedAttempt()
      await emailVerifications.save(pending)
      throw invalidCode()
    }

    user.changePassword(await hasher.hash(newPassword))
    // The code reached the inbox, which proves the address as well.
    if (!user.isEmailVerified) {
      user.verifyEmail(clock.now())
    }
    await users.save(user)
    await emailVerifications.deleteByUserId(asEntityId(user.id))
    await sessions.revokeAll(user.id, clock.now())

    return toUserView(user)
  }
}
