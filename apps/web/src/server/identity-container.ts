import { asEntityId } from '@lifedeck/domain'
import {
  makeAuthenticateApiKey,
  makeChangePassword,
  makeConfirmPasswordReset,
  makeCreateApiKey,
  makeCreateGuestUser,
  makeGetGoogleAuthUrl,
  makeGetUser,
  makeListApiKeys,
  makeRegisterWithEmail,
  makeRenameUser,
  makeRequestEmailVerification,
  makeRequestPasswordReset,
  makeRevokeApiKey,
  makeRevokeSessions,
  makeSignInWithApple,
  makeSignInWithEmail,
  makeSignInWithGoogle,
  makeVerifyEmail,
  type ApiKeyRepository,
  type AppleGrants,
  type Clock,
  type CodeGenerator,
  type EmailSender,
  type EmailVerificationRepository,
  type IdGenerator,
  type IdentityTokenVerifier,
  type KeyHasher,
  type OAuthProvider,
  type PasswordHasher,
  type SessionRevocationStore,
  type TokenGenerator,
  type UnitOfWork,
  type UserRepository,
} from '@lifedeck/application'
import {
  AppleIdentityVerifier,
  GoogleOAuthProvider,
  HttpAppleTokenClient,
  PrismaAppleGrantStore,
  type createTransactionalClient,
} from '@lifedeck/infrastructure'
import { siteUrl } from '@/lib/site'

// The iOS app's bundle id, the audience of its Sign in with Apple tokens.
const APPLE_BUNDLE_ID = 'com.gbs.lifedeck'

const APPLE_TEAM_ID = '7NDK3458CP'

export type IdentityDependencies = {
  users: UserRepository
  emailVerifications: EmailVerificationRepository
  sessions: SessionRevocationStore
  apiKeys: ApiKeyRepository
  hasher: PasswordHasher
  keyHasher: KeyHasher
  emailSender: EmailSender
  oauth: OAuthProvider
  appleIdentity: IdentityTokenVerifier
  appleGrants: AppleGrants | undefined
  tokens: TokenGenerator
  codes: CodeGenerator
  ids: IdGenerator
  clock: Clock
  unitOfWork: UnitOfWork
}

export function buildIdentity({
  users,
  emailVerifications,
  sessions,
  apiKeys,
  hasher,
  keyHasher,
  emailSender,
  oauth,
  appleIdentity,
  appleGrants,
  tokens,
  codes,
  ids,
  clock,
  unitOfWork,
}: IdentityDependencies) {
  const verification = {
    users,
    emailVerifications,
    hasher,
    codes,
    emailSender,
    ids,
    clock,
    unitOfWork,
  }
  return {
    createGuestUser: makeCreateGuestUser({ users, ids, clock }),
    getUser: makeGetUser({ users }),
    registerWithEmail: makeRegisterWithEmail(verification),
    requestEmailVerification: makeRequestEmailVerification(verification),
    verifyEmail: makeVerifyEmail({ users, emailVerifications, hasher, clock }),
    requestPasswordReset: makeRequestPasswordReset(verification),
    confirmPasswordReset: makeConfirmPasswordReset({
      users,
      emailVerifications,
      hasher,
      sessions,
      clock,
    }),
    signInWithEmail: makeSignInWithEmail({ users, hasher }),
    signInWithGoogle: makeSignInWithGoogle({
      users,
      oauth,
      sessions,
      ids,
      clock,
    }),
    signInWithApple: makeSignInWithApple({
      users,
      apple: appleIdentity,
      sessions,
      ids,
      clock,
      grants: appleGrants,
    }),
    getGoogleAuthUrl: makeGetGoogleAuthUrl({ oauth }),
    changePassword: makeChangePassword({ users, hasher, sessions, clock }),
    revokeSessions: makeRevokeSessions({ sessions, clock }),
    sessionsValidFrom: (userId: string): Promise<Date | null> =>
      sessions.validFrom(asEntityId(userId)),
    renameUser: makeRenameUser({ users }),
    createApiKey: makeCreateApiKey({
      apiKeys,
      hasher: keyHasher,
      tokens,
      ids,
      clock,
    }),
    listApiKeys: makeListApiKeys({ apiKeys }),
    revokeApiKey: makeRevokeApiKey({ apiKeys, clock }),
    authenticateApiKey: makeAuthenticateApiKey({
      apiKeys,
      hasher: keyHasher,
      clock,
    }),
  }
}

export type IdentityContainer = ReturnType<typeof buildIdentity>

export function buildAppleIdentityVerifier(): AppleIdentityVerifier {
  return new AppleIdentityVerifier({ audiences: [APPLE_BUNDLE_ID] })
}

// Without the Sign in with Apple key the app still signs in; only the grant
// revocation on account deletion is skipped.
export function buildAppleGrants(
  db: ReturnType<typeof createTransactionalClient>,
): AppleGrants | undefined {
  const keyId = process.env.APPLE_SIGNIN_KEY_ID?.trim()
  const privateKey = process.env.APPLE_SIGNIN_PRIVATE_KEY?.replace(/\\n/g, '\n')
  if (!keyId || !privateKey) {
    return undefined
  }
  return {
    client: new HttpAppleTokenClient({
      teamId: APPLE_TEAM_ID,
      keyId,
      privateKey,
      clientId: APPLE_BUNDLE_ID,
    }),
    store: new PrismaAppleGrantStore(db),
  }
}

export function buildGoogleProvider(): GoogleOAuthProvider {
  return new GoogleOAuthProvider({
    clientId: process.env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    redirectUri:
      process.env.GOOGLE_REDIRECT_URI ??
      `${siteUrl()}/api/v1/auth/google/callback`,
  })
}
