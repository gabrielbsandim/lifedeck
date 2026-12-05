# Known limitations

What is knowingly not done, why, and what it costs. Each item was looked at and
left for a reason; none is a surprise.

## Security

- **No key rotation for the token cipher.** Calendar and video tokens are
  encrypted with one key (`CALENDAR_TOKEN_KEY`). Rotating it means re-encrypting
  production tokens, and a failed run disconnects every calendar. Needs a
  versioned ciphertext format first.
- **Native sign-in code is not bound to a verifier (PKCE).** A code
  intercepted on the device could be redeemed by another app.
- **Login CSRF on `web-handoff`** and one `safeReturnTo` case with a tab
  character are unconfirmed: they need a browser reproduction before a fix.
- **`BookingClient.notes` is stored in plain text.** A host can write health or
  personal details there.
- **Provider tokens are not revoked on account deletion.** The rows are
  deleted, but the Google grant stays valid until it expires or the user
  removes it.
- **The data export is incomplete.** It has not kept up with every table
  added since it was written.
- **CORS on the public API answers `*`.** Requests still need an API key or a
  session cookie, which `SameSite=Lax` keeps off cross-site calls.

## Assistant

- **An image description enters the turn unfenced.** Text read from a picture
  becomes the user turn itself, so the fence that protects tool results does
  not apply to it. The confirmation gate still holds: nothing destructive runs
  in that turn.
- **The confirmation gate does not read intent.** It proves nothing is deleted
  in the turn that proposed it. Whether the next message meant yes is still the
  model's reading.
- **Guests can farm credits.** The guest limiter allows five guest accounts
  per minute per IP and each one starts with free credits. Closing it changes
  the onboarding, so it is a product decision.
- **No provider fallback and no streaming.** A provider outage fails the turn
  (the credit is refunded). Replies arrive whole.
- **The capability suite is small and not a guarantee.** The eight scenarios it
  started with moved to the gated regression suite on 2026-12-05; the four
  harder ones that replaced them also pass 3 of 3 today, so it currently points
  at no open gap. See [assistant-evals.md](./assistant-evals.md).
- **Evals run on demand, not on a schedule and not on every PR.** They call paid
  APIs and are not deterministic, so they run locally before a change to the
  prompt or the tools is merged. Nothing forces that run.

## Architecture

- **`container.ts` is still one long composition root** (about 1,150 lines, down
  from about 1,500). Identity, billing, tasks, notifications and booking have
  their own modules, and a smoke test pins the surface. Calendar, the assistant
  and habits are still wired in the root.
- **Configuration is read from the environment where it is used.** There is no
  single typed config object validated at boot and injected into the adapters;
  the infrastructure adapters read `process.env` directly.
- **Four in-memory adapters live under `application/src/testing`** and are used
  by production as the fallback when Redis is not configured. They belong in
  their own folder, under the coverage gate.
- **Web and mobile duplicate about 1,670 lines** of screen logic across 21 file
  pairs that should live in `@lifedeck/client`.
- **Most routes still repeat their guards inline.** Errors map to a status
  through one table, and a shared `route()` wrapper exists, but only the booking
  host routes and the API key routes use it (20 of 112 route files). 66 files
  still authenticate by hand. Each remaining group moves behind its own route
  tests, and most have none yet.

## Observability

- **The request id reaches logs only inside `route()`.** Every response carries
  `x-request-id`, and audit events carry it everywhere, but a log line from a
  route that is not on the wrapper has no id.
- **Sentry transactions are not scrubbed.** Error events go through
  `beforeSend`; performance transactions keep their URLs as sent.
- **Redaction is by pattern.** Emails, phone numbers, tokens and secret-named
  keys are caught. A name or an address inside free text is not.
- **Assistant spans are logs and Sentry spans, not OpenTelemetry.** There is no
  trace export to another backend, and a span is only in Sentry when the request
  was sampled (10%).
- **The audit trail records successes only**, has no retention policy and no
  screen. Rows are read with SQL.
- **Preview deployments do not boot.** The Preview environment has no database
  or site URL, and the app refuses to start without them, so a change is checked
  by CI (unit, integration, e2e) and on production after deploy, not on a
  preview.

## Billing

- **A webhook with a bad signature now answers 401**, so a wrong secret pauses
  the Asaas queue after 15 failures instead of dropping events in silence.
  Nothing alerts on that pause except the provider's own email.

## Testing

- **The 95% gate covers logic, not the repository.** 40 adapter files, 74 of
  112 route files and all React components are outside it. See
  [testing.md](./testing.md).
- **15 Prisma repositories have no integration test.** Their queries are
  exercised only through e2e.
- **The OpenAPI document covers 50 of 112 route paths.**
- **`pnpm audit` does not gate CI.** See [security.md](./security.md).
- **`apps/mobile` is outside the boundary lint rules.** It uses the Expo
  config.
