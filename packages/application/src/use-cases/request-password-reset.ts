import { EmailVerification, asEntityId } from '@lifedeck/domain'
import { requestPasswordResetSchema } from '@/dtos/user-dto'
import { VERIFICATION_TTL_MINUTES } from '@/use-cases/register-with-email'
import type { Clock } from '@/ports/clock'
import type { CodeGenerator } from '@/ports/code-generator'
import type { EmailLocale, EmailSender } from '@/ports/email-sender'
import type { EmailVerificationRepository } from '@/ports/email-verification-repository'
import type { IdGenerator } from '@/ports/id-generator'
import type { PasswordHasher } from '@/ports/password-hasher'
import type { UnitOfWork } from '@/ports/unit-of-work'
import type { UserRepository } from '@/ports/user-repository'

type Dependencies = {
  users: UserRepository
  emailVerifications: EmailVerificationRepository
  hasher: PasswordHasher
  codes: CodeGenerator
  emailSender: EmailSender
  ids: IdGenerator
  clock: Clock
  unitOfWork: UnitOfWork
}

// Resolves the same way for an unknown email, so the caller cannot tell whether
// an account exists. The code lives in the email verification row: one pending
// code per user, replaced by every request.
export function makeRequestPasswordReset({
  users,
  emailVerifications,
  hasher,
  codes,
  emailSender,
  ids,
  clock,
  unitOfWork,
}: Dependencies) {
  return async function requestPasswordReset(
    input: unknown,
    locale: EmailLocale = 'en',
  ): Promise<void> {
    const { email } = requestPasswordResetSchema.parse(input)

    const user = await users.findByEmail(email.trim().toLowerCase())
    if (!user?.email || user.isGuest) {
      return
    }

    const code = codes.generate()
    const now = clock.now()
    const verification = EmailVerification.create({
      id: ids.generate(),
      userId: asEntityId(user.id),
      codeHash: await hasher.hash(code),
      expiresAt: new Date(now.getTime() + VERIFICATION_TTL_MINUTES * 60_000),
      createdAt: now,
    })
    await unitOfWork.run(async () => {
      await emailVerifications.deleteByUserId(asEntityId(user.id))
      await emailVerifications.save(verification)
    })
    await emailSender.sendPasswordResetCode(user.email, code, locale)
  }
}
