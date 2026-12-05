import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { Redis } from '@upstash/redis'
import { log } from '@/server/api/logger'
import { appConfig } from '@/server/config'

// Native Google sign-in handoff.
//
// The OAuth callback runs in a system browser, so it cannot hand the session to
// the app the way it hands it to the web (an httpOnly cookie). Redirecting to
// `lifedeck://...?token=<jwt>` would put a 7-day session token in a URL that a
// hostile app registered on the same custom scheme could intercept, so instead
// the callback stores the token under a single-use code with a short TTL and
// redirects with only that code. The app exchanges it once, over HTTPS, for the
// real token; a stolen code is useless after the first exchange or 2 minutes.

const CODE_PREFIX = 'lifedeck/native-auth/'
const CODE_TTL_SECONDS = 120

// The `.native` marker travels inside the OAuth state (which is echoed back by
// Google and compared against the state cookie), so the callback knows which
// platform started the flow without a second cookie.
const NATIVE_STATE_SUFFIX = '.native'

// base64url of a SHA-256 digest, which is what RFC 7636 calls S256.
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/

export function isPkceChallenge(value: string | null): value is string {
  return value !== null && CHALLENGE.test(value)
}

// The challenge rides in the state too. It is a hash, safe for Google to echo,
// and the state cookie already proves the callback got back what was sent.
// Anything that is not a well-formed challenge is left out of the state.
export function nativeAuthState(challenge: string | null = null): string {
  const bound = isPkceChallenge(challenge) ? `.${challenge}` : ''
  return `${randomUUID()}${bound}${NATIVE_STATE_SUFFIX}`
}

// `platform=native` marks the state so the callback hands the session to the
// app over a single-use code instead of setting a browser cookie.
export function oauthStateFor(
  platform: string | null,
  challenge: string | null,
): string {
  return platform === 'native' ? nativeAuthState(challenge) : randomUUID()
}

export function challengeOfNativeState(state: string): string | null {
  const [, challenge] = state.slice(0, -NATIVE_STATE_SUFFIX.length).split('.')
  return isPkceChallenge(challenge ?? null) ? (challenge as string) : null
}

export function isNativeAuthState(state: string | null): boolean {
  return state !== null && state.endsWith(NATIVE_STATE_SUFFIX)
}

let client: Redis | null | undefined

function getRedis(): Redis | null {
  if (client !== undefined) {
    return client
  }
  const { url, token } = appConfig().redis
  client = url && token ? new Redis({ url, token }) : null
  return client
}

// Exposed for tests: the module caches the client, so a test that changes the
// env needs a way to drop it.
export function resetNativeAuthClient(): void {
  client = undefined
}

// Stores a value under a fresh single-use code. Returns null when Redis is
// unavailable, so the caller can fail loudly instead of handing out a dead code.
export async function storeSingleUseCode(
  prefix: string,
  value: string,
  ttlSeconds: number,
): Promise<string | null> {
  const redis = getRedis()
  if (!redis) {
    log('error', 'single-use code requested without Redis configured', {
      prefix,
    })
    return null
  }
  const code = randomUUID()
  try {
    await redis.set(`${prefix}${code}`, value, { ex: ttlSeconds })
    return code
  } catch (error) {
    log('error', 'failed to store single-use code', {
      prefix,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

// Reads and deletes the code in one step so a replayed code never resolves.
export async function claimSingleUseCode(
  prefix: string,
  code: string,
): Promise<string | null> {
  const redis = getRedis()
  if (!redis) {
    return null
  }
  try {
    const value = await redis.getdel<string>(`${prefix}${code}`)
    return typeof value === 'string' && value.length > 0 ? value : null
  } catch (error) {
    log('error', 'failed to claim single-use code', {
      prefix,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

const BOUND = 'pkce:'
const CHALLENGE_LENGTH = 43

function challengeFor(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

function matches(verifier: string, challenge: string): boolean {
  return timingSafeEqual(
    Buffer.from(challengeFor(verifier)),
    Buffer.from(challenge),
  )
}

// With a challenge, the code is only worth something to whoever holds the
// verifier, which never left the app that started the sign-in.
export function issueNativeAuthCode(
  sessionToken: string,
  challenge: string | null = null,
): Promise<string | null> {
  const value = challenge
    ? `${BOUND}${challenge}:${sessionToken}`
    : sessionToken
  return storeSingleUseCode(CODE_PREFIX, value, CODE_TTL_SECONDS)
}

export async function claimNativeAuthCode(
  code: string,
  verifier: string | null = null,
): Promise<string | null> {
  const value = await claimSingleUseCode(CODE_PREFIX, code)
  // No challenge means an app build from before PKCE started the sign-in. It
  // is redeemed as it always was until those builds are gone.
  if (!value?.startsWith(BOUND)) {
    return value
  }
  const challenge = value.slice(BOUND.length, BOUND.length + CHALLENGE_LENGTH)
  if (!verifier || !matches(verifier, challenge)) {
    return null
  }
  return value.slice(BOUND.length + CHALLENGE_LENGTH + 1)
}

// Deep link the app listens on. Kept here so the callback and the app agree on
// one shape; the scheme matches `expo.scheme` in apps/mobile/app.json.
export function nativeAuthRedirect(params: {
  code?: string
  error?: string
}): string {
  const query = params.code
    ? `code=${encodeURIComponent(params.code)}`
    : `error=${encodeURIComponent(params.error ?? 'auth_failed')}`
  return `lifedeck://auth?${query}`
}
