# Authentication & identity

Lifedeck is no-account-first: every visitor starts as a guest, and a guest can be
upgraded in place to a real account without losing any data. Sessions are signed
`HttpOnly` cookies (jose, HS256); the cookie holds only the user id and the
issue time, and native apps send the same JWT as a Bearer token.

### Session revocation

`users.sessions_valid_from` marks every token issued before it as dead.
Changing the password sets it (the route answers with a fresh `{ data, token }`
and cookie so the caller stays signed in), and so does
`DELETE /api/v1/sessions?scope=all` ("Sign out everywhere"). The lookup is
cached per instance for 60 seconds, so another instance honours a revocation
within a minute. `iat` has one-second resolution: a token minted in the same
second as the revocation survives it.

Claiming a guest (Google or Apple sign-in on a guest id) also bumps
`sessions_valid_from`, so every token issued while that id was a guest dies. The
sign-in response carries a fresh token and cookie minted after the bump, in the
same second at the earliest, which survives it. The route also drops the local
cache entry so the revocation applies on that instance at once.

## Account states

A `User` moves through three states on a single row (no data migration between
them):

| State | `isGuest` | `email` | `passwordHash` | `emailVerifiedAt` |
| --- | --- | --- | --- | --- |
| Guest | `true` | `null` | `null` | `null` |
| Email account (unverified) | `false` | set | set | `null` |
| Email account (verified) | `false` | set | set | set |
| Google account | `false` | set | `null` | set (trusted from Google) |

`User.register({ email, passwordHash, emailVerifiedAt })` performs the upgrade;
`verifyEmail(at)` and `changePassword(hash)` mutate the registered account.

## Email + password

1. `registerWithEmail(userId, { email, password })` upgrades the current guest:
   it checks the email is free, hashes the password (`Argon2PasswordHasher`,
   argon2id via `@node-rs/argon2`), stores a hashed 6-digit code in
   `email_verifications` (15 min TTL), and emails it. Legacy scrypt hashes still
   verify and are transparently re-hashed to argon2id on the next sign-in.
2. `verifyEmail(userId, { code })` checks the code is present, unexpired, and
   matches, then sets `emailVerifiedAt` and clears the verification row.
3. `signInWithEmail({ email, password })` verifies credentials and the route
   issues a fresh session cookie.

Verification codes are sent through the `EmailSender` port. In production the
adapter is `ResendEmailSender`; with no `RESEND_API_KEY` the container falls back
to `ConsoleEmailSender`, which logs the code to stdout (used for local dev and
browser verification).

## Password reset

`POST /api/v1/auth/forgot-password` takes `{ email }` and always answers `200`.
`requestPasswordReset` runs in `after()`, so response time does not reveal
whether the account exists. For a registered (non guest) account it stores a
hashed 6-digit code in `email_verifications` (the same row and 15 min TTL as
email verification, so a new request replaces any pending code) and emails it
through `EmailSender.sendPasswordResetCode`.

`POST /api/v1/auth/reset-password` takes `{ email, code, newPassword }` (same
password rule as register). `confirmPasswordReset` checks the code, hashes the
new password, deletes the code (single use), marks the email verified if it was
not (the code reached the inbox), and calls `SessionRevocationStore.revokeAll`.
The route then issues a fresh token, as a cookie and in the `{ data, token }`
body that the native app stores. A Google-only account (`passwordHash` null) can
set a password this way. An unknown email, a missing, wrong or expired code all
answer the same `422` message.

Guessing the code is bounded by two rate limits on the confirm route: per email
plus IP, and per email alone (8 attempts per 5 minutes), so spreading guesses
across IPs does not help. Without Upstash configured both limits are no-ops, as
for every auth route. The web and mobile `AuthDialog` reach it from "Forgot
password?" in sign-in mode: email step, then code and new password, then the
dialog closes signed in.

## Google OAuth

`GET /api/v1/auth/google` redirects to Google with a random `state` stored in a
short-lived `HttpOnly` cookie. The callback verifies `state`, exchanges the code
through the `OAuthProvider` port (`GoogleOAuthProvider`), and then
`signInWithGoogle(code)` either returns the existing user for that email or
creates a new verified account. An existing account only counts when its email
is verified: a password account that never confirmed the address loses the
address and its password (`User.releaseUnverifiedEmail`), so nobody can plant an
account on someone else's email and wait for them to sign in with a provider.
When that unverified account is the one signed in on the device, it is claimed
like a guest and keeps its data. Requires `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET`; `GOOGLE_REDIRECT_URI` is optional and defaults to
`<NEXT_PUBLIC_SITE_URL>/api/v1/auth/google/callback`.

## Sign in with Apple

`POST /api/v1/auth/apple` takes `{ identityToken, fullName?, authorizationCode? }`
from the iOS app.
`AppleIdentityVerifier` checks the RS256 signature against
`https://appleid.apple.com/auth/keys`, the issuer and the audience (the bundle id
`com.gbs.lifedeck`, a constant in the container), then `signInWithApple` signs in
by email through the same path as Google, claiming the requesting guest. A bad
token answers 401. Sign-in itself needs no secret.

App Store review requires revoking the grant when the account is deleted. With
`APPLE_SIGNIN_KEY_ID` and `APPLE_SIGNIN_PRIVATE_KEY` (a Sign in with Apple .p8
key of team `7NDK3458CP`, PEM text, `\n` escapes accepted) the sign-in trades
`authorizationCode` at `/auth/token` for a refresh token, stored encrypted in
`apple_grants`, and `deleteUser` posts it to `/auth/revoke` before deleting.
Both calls are best effort: a failure never blocks a sign-in or a deletion.

`deleteUser` also ends the grants behind the account's calendar and video
connections before the rows cascade away (`makeRevokeProviderGrants`): Google
Calendar and Google Meet through Google's revocation endpoint, Zoom by
refreshing and revoking the fresh access token. A provider that fails is logged
and skipped. Google ends the whole grant of that Google account to this app, so
another Life Deck account connected to the same Google account has to reconnect.
Without the key the grant is neither stored nor revoked.

### Carrying a guest over on native

The system browser behind the native flow has no app session (the app sends a
Bearer and no cookies), so the callback cannot tell which guest is signing in.
A guest app first calls `POST /api/v1/auth/guest-claim` with its Bearer. For a
guest without an email, the API stores a random single-use ticket in Redis (same
store as the native codes, 10 minute TTL) that maps to the guest id, and returns
`{ ticket }`. The app opens `/api/v1/auth/google?platform=native&ticket=<ticket>`;
the start route keeps the ticket in an `HttpOnly` cookie (`lifedeck_guest_claim`,
never in the state Google echoes, never a session token in a URL), and the
callback redeems it with `GETDEL` to get the `guestId` passed to
`signInWithGoogle`. A redeemed ticket wins over a session in the same browser;
without a ticket the callback falls back to the session, so old builds behave as
before (no claim, no error). A malformed ticket is ignored.

A ticket in a URL can be planted on someone else, so the claim revokes every
session issued before it (see Session revocation): a planted ticket never leaves
the old guest token with access to the newly registered account. Sign in with
Apple takes the same path through `signInWithProfile`, so it revokes the same way.

Native clients use single-use codes in Redis to cross between the app and a
browser in both directions: `POST /api/v1/auth/native` after Google sign-in, and
`/api/v1/auth/web-handoff` to open a web page (billing) as the same account. See
[mobile.md](./mobile.md#auth).

The Google sign-in code is bound with PKCE (RFC 7636, S256). The app makes a
random verifier, keeps it in the keychain and opens
`/api/v1/auth/google?platform=native&challenge=<base64url(sha256(verifier))>`.
The challenge travels inside the OAuth state, the callback stores it beside the
session token, and `POST /api/v1/auth/native` takes `{ code, verifier }` and
answers 401 unless the verifier hashes to that challenge. A wrong or missing
verifier still spends the code. A sign-in started without a challenge, which is
what an app build from before this did, is redeemed by the code alone.

## Account settings

`renameUser`, `changePassword` (verifies the current password first),
`setCarryOverMode`, `setTimezone`, and `deleteUser` (DB cascade removes owned
lists, tasks, recurring tasks, members, and verification rows; assignments are
nulled). Sign-out and account deletion clear the session cookie. The `UserView`
exposes a `hasPassword` flag so the UI hides the change-password form for
Google-only accounts.

Profile photos are uploaded to **Vercel Blob** (`FileStorage` port,
`VercelBlobStorage` adapter): the client crops to a 256px square WebP, `POST
/api/v1/account/avatar` validates the type (PNG/JPEG/WebP) and 512 KB cap, stores
the blob, and persists its https URL on `user.avatarUrl`; `DELETE` removes it.
Replacing an avatar deletes the previous blob (best-effort). Signing in with
Google imports the profile picture as the initial avatar when present. Requires
`BLOB_READ_WRITE_TOKEN` (a no-op error otherwise).

`setTimezone` persists the user's IANA `timezone` (`PATCH
/api/v1/account/timezone`). The account dialog auto-detects the browser zone
once per account+browser and offers a manual IANA picker with a "use device
time zone" reset; a manual choice is pinned client-side and never auto-reverted.
See [recurrence.md](./recurrence.md#timezone) for how the zone drives "today".

## Ports (application layer)

`PasswordHasher`, `CodeGenerator`, `EmailSender`, `OAuthProvider`, and
`EmailVerificationRepository` are interfaces in `@lifedeck/application`, with
production adapters in `@lifedeck/infrastructure` and fakes in
`@lifedeck/application/testing` for the use-case tests.
