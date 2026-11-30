import { ValidationError } from '@lifedeck/domain'
import { type UserView } from '@/dtos/user-dto'
import type { Clock } from '@/ports/clock'
import type { IdGenerator } from '@/ports/id-generator'
import type { OAuthProvider } from '@/ports/oauth-provider'
import type { SessionRevocationStore } from '@/ports/session-revocation-store'
import type { UserRepository } from '@/ports/user-repository'
import { makeSignInWithProfile } from '@/use-cases/sign-in-with-profile'

type Dependencies = {
  users: UserRepository
  oauth: OAuthProvider
  sessions: SessionRevocationStore
  ids: IdGenerator
  clock: Clock
}

export function makeSignInWithGoogle({
  users,
  oauth,
  sessions,
  ids,
  clock,
}: Dependencies) {
  const signInWithProfile = makeSignInWithProfile({
    users,
    sessions,
    ids,
    clock,
  })
  return async function signInWithGoogle(
    code: string,
    guestId?: string | null,
    locale?: string,
  ): Promise<UserView> {
    const profile = await oauth.exchangeCode(code)
    if (!profile.emailVerified) {
      throw new ValidationError('This Google account email is not verified.')
    }
    return signInWithProfile(profile, guestId, locale)
  }
}
