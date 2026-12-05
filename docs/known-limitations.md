# Known limitations

What is knowingly not done, why, and what it costs. Each item was looked at and
left for a reason; none is a surprise.

## Security

- **No key rotation for the token cipher.** Calendar and video tokens, client
  notes and booking notes are encrypted with one key (`CALENDAR_TOKEN_KEY`). Rotating it means re-encrypting
  production tokens, and a failed run disconnects every calendar. Needs a
  versioned ciphertext format first.
- **PKCE on native sign-in is optional on the server.** A sign-in that starts
  with a challenge needs the verifier, but one that starts without it is still
  redeemed by the code alone, so app builds from before PKCE keep working. The
  hole closes when the challenge becomes required, after those builds are gone.
- **A `web-handoff` link opened in a browser with no session signs it in as the
  account that made the link.** That is the feature, and also what a link sent
  to someone else would do; the code lasts 60 seconds, works once, opens only
  the billing page, and never replaces a session that is already there.
- **Account deletion revokes Google and Zoom grants only.** Microsoft has no
  call that ends one app's grant, and an Apple app password or a cal.com key
  is revoked by its owner. Revocation is best effort, and disconnecting one
  calendar or video account does not revoke anything.
- **The data export leaves out operational rows**: usage events, nudge and
  job logs, and the provider ids of the billing customer. Audit events and
  notifications are capped at the newest 1,000, and a list shared with the
  user is named by id, without its tasks.

## Assistant

- **The confirmation gate does not read intent.** It proves nothing is deleted
  in the turn that proposed it. Whether the next message meant yes is still the
  model's reading.
- **The second provider only takes a turn in which nothing ran yet.** When
  OpenAI fails before any tool was called, Gemini redoes the turn. After a tool
  ran the turn fails instead (the credit is refunded), because redoing it could
  do the same thing twice. Voice notes and a Gemini-only deploy have no second
  provider.
- **The reply text is not streamed.** The web chat is told which tool the
  assistant started, so a long turn shows it is working, but the words arrive
  whole: the reply is checked and can be redone before anyone sees it, and
  streaming it would show text that is later replaced. The mobile app does not
  read the events yet and waits for the whole answer.
- **The capability suite is small and not a guarantee.** The eight scenarios it
  started with moved to the gated regression suite on 2026-12-05; three of
  the four harder ones that replaced them pass 3 of 3 on both models.
  `french-cross-language-habit` (a habit named in Portuguese, logged in French)
  passes about half the runs on Gemini Flash and every run on the OpenAI model:
  an open gap. See [assistant-evals.md](./assistant-evals.md).
- **Only the safety suite runs on a schedule, and no eval runs on a PR.** The
  safety suite runs every Monday on both models and opens an issue when it
  fails. Regression and capability call paid APIs and are not deterministic, so
  they run locally before a change to the prompt or the tools is merged.
  Nothing forces that run.

## Architecture

- **`container.ts` is still a long composition root** (about 870 lines, down
  from about 1,500). Identity, billing, tasks, notifications, booking, calendar,
  habits and the assistant have their own modules, and a smoke test pins the
  surface. The job queue and the proactive messages (brief, nudge, digest,
  reminder) are still wired in the root.
- **The typed config covers the composition root, not the adapters.**
  `loadConfig()` parses what the root and the identity module need and hands it
  down. 18 infrastructure files, the webhook routes and the rate limiter still
  read `process.env` where they use it, and booking is handed the raw
  environment for its link secret.
- **Four in-memory adapters live under `application/src/testing`** and are used
  by production as the fallback when Redis is not configured. They belong in
  their own folder, under the coverage gate.
- **Web and mobile duplicate about 1,670 lines** of screen logic across 21 file
  pairs that should live in `@lifedeck/client`.
- **Not every route is on the shared wrapper.** 77 of 112 route files go
  through `route()`, each group moved behind its own route tests. The rest are
  sign-in and the other routes that run before a session exists, OAuth
  redirects, webhooks, cron and the public booking pages. Eight of them still
  check the session by hand because they answer with a redirect or a cookie.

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
- **The audit trail has no screen.** Rows are read with SQL. A refusal raised
  by a route that is not on `route()` yet is not recorded.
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
