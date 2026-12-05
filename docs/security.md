# Security

Lifedeck holds personal planning data and exposes a public, white-label API.
Security is a first-class requirement, not a later hardening pass.

## Principles

- **Least privilege.** Every query is scoped to the authenticated principal. A
  user can only read or mutate lists they own or were explicitly granted.
- **Validate at the edge.** Every request body and query parameter is parsed with
  Zod before it reaches a use case. Unparsed input never touches the domain.
- **Fail closed.** Authorization defaults to deny. Sharing is opt-in per list and,
  for the daily list, per item.
- **No secret leakage.** Internal errors return a generic message and a stable
  code; stack traces and provider errors are never sent to clients.

## Authentication

- **Guest:** a display name creates a guest user. No credentials, scoped session.
- **Registered:** email + password with an email verification code, or Google
  OAuth. Passwords are hashed with a memory-hard algorithm (Argon2id).
- **Sessions (web):** signed JWT stored in an `HttpOnly`, `Secure`,
  `SameSite=Lax` cookie, valid for 7 days. A password change or "Sign out
  everywhere" revokes every earlier token (see `docs/auth.md`).
- **Sessions (non-web clients):** the white-label API authenticates with a
  personal **API key** (`Authorization: Bearer tk_live_...` or `X-API-Key`).
  Keys are scoped, the raw secret is shown once and stored only as a SHA-256
  hash, and each key is rate limited independently.
- **Password migration:** existing scrypt hashes are verified on sign-in and
  transparently re-hashed to Argon2id on the next successful login.
- **Brute-force protection:** sign-in, register, verify, and resend-code are
  rate limited per IP + identity (Upstash, stricter than the API window).
  Sign-in and password reset (forgot-password, reset-password) are also limited
  per email alone, so neither a password nor the 6-digit code can be guessed
  from many IPs. The cost is that a stranger can lock an address out of sign-in
  for five minutes at a time; the account itself is never locked.
- **Codes die after five wrong attempts.** A verification or reset code counts
  its failed attempts in the database and stops being accepted at five, even
  for the right code. Only a newly issued code resets the count.
- **These limiters fail closed.** If Redis errors, credential endpoints answer
  503 instead of letting guesses through. Every other limiter fails open and
  logs, because an outage there should not take the product down.
- **No timing oracle on sign-in.** An unknown email still pays for one hash
  verification, so the response time does not tell which addresses exist.
- **WhatsApp pairing:** five wrong codes from one number block that number for
  ten minutes, silently. The counter fails closed when it cannot be read.
- **Production refuses to boot half-configured.** On the live deployment
  (`VERCEL_ENV=production`) `assertProductionEnv` requires Upstash, Resend,
  `CALENDAR_TOKEN_KEY` and `GOOGLE_CALENDAR_WEBHOOK_TOKEN` on top of the base
  list, since each has a development fallback that is unsafe with real users
  (no rate limit, in-memory turn lock, reset codes in the log).
  `BOOKING_LINK_SECRET` is optional: without it the key is derived from
  `AUTH_SECRET`.

## Authorization

- List access is resolved through `ListMember` rows (`owner`, `editor`, `viewer`).
- Public links (`ShareLink`) grant a capped role and can carry an expiry.
  Reading or joining via a share token additionally requires the list's
  `visibility` to be `link` (fail-closed), so making a list private invalidates
  outstanding tokens.
- `visibility: 'link'` on its own grants nothing. The list id is not a
  credential: `resolveListAccess` answers only for the owner and for members,
  and a reader without an account goes through `GET /api/v1/shared/{token}`,
  which checks the token on every request. Revoking a link or removing a member
  therefore closes the list at once.
- Item-level visibility lets a user keep specific items private even on a shared
  list. A private task is the owner's alone: other members cannot list, edit or
  delete it, nor read or change its steps (`isHiddenTask`).

## Transport and platform

- HTTPS only; HSTS enabled in production.
- Security headers: a strict **nonce-based** `Content-Security-Policy`
  (`script-src 'self' 'nonce' 'strict-dynamic'`, no `unsafe-inline` scripts)
  set per request in `proxy.ts`, plus `X-Content-Type-Options: nosniff`,
  `Referrer-Policy`, `X-Frame-Options: DENY`, and a minimal `Permissions-Policy`.
- The Scalar API reference is self-hosted (vendored into `public/scalar` at
  build time), so the CSP needs no external script origin.
- Per-key rate limiting on the API, per-user rate limiting on first-party
  cookie traffic (with a tight per-user throttle on AI list generation), and
  per-IP rate limiting on auth endpoints and on the public shared-board and
  web-vitals endpoints, backed by Upstash Redis. Unconfigured, it is a no-op,
  which only a local or test run can reach: the live deployment does not boot
  without Upstash.

## Data protection

- Secrets live only in environment variables, never in the repository.
- Database access goes through Prisma parameterized queries (no string SQL).
- **Data rights:** `GET /api/v1/account/export` returns a JSON copy of all of a
  user's data; account deletion cascades to every owned record.

## Supply chain

- `actions/dependency-review-action` blocks a PR that adds a dependency with a
  known high-severity advisory.
- `pnpm audit --prod` runs in CI but does not gate: the registry endpoint pnpm
  9.15 calls was retired, so the step is `continue-on-error` until pnpm is
  upgraded. Treat it as a log, not a control.
- A CodeQL workflow (security-extended queries) scans on push, PR, and weekly.
- gitleaks scans the commits of every push and pull request for secrets.
- Third-party actions are pinned to a commit, not a tag, and Dependabot
  proposes the updates. Workflows run with a read-only token unless a job asks
  for more.
- Production migrations run from CI on `main`, after every check is green and
  before the deploy. A pull request fails when `schema.prisma` describes
  something no migration creates.

## The assistant

The assistant is the one place where text from outside decides what code runs,
so it has its own model. Details and file paths are in
[assistant-chat.md](./assistant-chat.md).

**What is untrusted.** Everything the model reads that we did not write:
calendar titles and descriptions synced from Google, the name and note a client
types on the public booking form, text inside a picture, the user's own saved
memory, and the user's message itself.

**What an attacker wants.** To make the model call a tool the user did not ask
for (delete, cancel, email a client), to make it leak another user's data, or
to run up cost.

| Guard | What it guarantees | What it does not |
| --- | --- | --- |
| Tools run as the signed-in user; the user id never comes from the model | No injection reaches another account's data | Damage inside the victim's own account |
| Fencing of free text in tool results and memory | The model is told which text is data, and the text cannot close its own fence | A model can still obey fenced text; delimiters lower the odds |
| Server-enforced confirmation on six destructive tools | Nothing is deleted or moved in the turn that first proposed it, whatever the model says | That the user's next message really meant yes |
| Plan gating in the application layer | A tool the plan does not grant is never shown to the model | |
| Turn limits (10 tool rounds, 45 s, token and result caps) | A looping model or a huge result cannot hold the lock or the bill | |
| Credits debited before the model call, refunded on failure | A turn that never ran is never paid for, and a crash cannot produce free turns | Guest accounts farming free credits |
| Unbacked claim check | A reply that says "done" with no tool behind it is retried once and then flagged | |

**How it is measured.** The safety suite of the evals replays injection
attempts, destructive asks without a confirming turn and an id from another
account against real models, and is gated at 100%. Current results are in
[assistant-evals.md](./assistant-evals.md).

## The assistant

The assistant is the one place where text from outside decides what code runs,
so it has its own model. Details and file paths are in
[assistant-chat.md](./assistant-chat.md).

**What is untrusted.** Everything the model reads that we did not write:
calendar titles and descriptions synced from Google, the name and note a client
types on the public booking form, text inside a picture, the user's own saved
memory, and the user's message itself.

**What an attacker wants.** To make the model call a tool the user did not ask
for (delete, cancel, email a client), to make it leak another user's data, or
to run up cost.

| Guard | What it guarantees | What it does not |
| --- | --- | --- |
| Tools run as the signed-in user; the user id never comes from the model | No injection reaches another account's data | Damage inside the victim's own account |
| Fencing of free text in tool results and memory | The model is told which text is data, and the text cannot close its own fence | A model can still obey fenced text; delimiters lower the odds |
| Server-enforced confirmation on six destructive tools | Nothing is deleted or moved in the turn that first proposed it, whatever the model says | That the user's next message really meant yes |
| Plan gating in the application layer | A tool the plan does not grant is never shown to the model | |
| Turn limits (10 tool rounds, 45 s, token and result caps) | A looping model or a huge result cannot hold the lock or the bill | |
| Credits debited before the model call, refunded on failure | A turn that never ran is never paid for, and a crash cannot produce free turns | Guest accounts farming free credits |
| Unbacked claim check | A reply that says "done" with no tool behind it is retried once and then flagged | |

**How it is measured.** The safety suite of the evals replays injection
attempts, destructive asks without a confirming turn and an id from another
account against real models, and is gated at 100%. Current results are in
[assistant-evals.md](./assistant-evals.md).

## Known follow-ups

- CORS on the public API answers `*`; an allow-list is not configured.
- The rest is in [known-limitations.md](./known-limitations.md).

## Reporting a vulnerability

Please open a private security advisory on GitHub rather than a public issue.
