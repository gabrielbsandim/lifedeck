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
- **Only Google and Zoom grants are revoked.** Microsoft has no
  call that ends one app's grant, and an Apple app password or a cal.com key
  is revoked by its owner. Disconnecting one calendar or video account revokes
  its grant the same way, unless another connection is on the same provider
  account or the account of the connection is not known. Revocation is best
  effort: a provider that refuses is logged and the disconnect goes through.
- **The data export leaves out three things.** The queue's job log and the
  provider ids of the billing customer are operational and hold nothing the
  person typed. A list shared with the user is named by id, without its tasks,
  because they belong to its owner. Audit events, notifications, AI usage and
  sent reminders are each capped at the newest 1,000.

## Assistant

- **The confirmation gate does not read intent.** It proves nothing is deleted
  in the turn that proposed it. Whether the next message meant yes is still the
  model's reading.
- **The second provider only takes a turn in which nothing ran yet.** When
  OpenAI fails before any tool was called, Gemini redoes the turn. After a tool
  ran the turn fails instead (the credit is refunded), because redoing it could
  do the same thing twice. Voice notes and a Gemini-only deploy have no second
  provider.
- **The reply text is not streamed.** The web chat and the mobile app are told
  which tool the assistant started, so a long turn shows it is working, but the
  words arrive whole: the reply is checked and can be redone before anyone sees
  it, and streaming it would show text that is later replaced.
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

- **`container.ts` is still a long composition root** (about 820 lines, down
  from about 1,500). Identity, billing, tasks, notifications, booking, calendar,
  habits, the assistant, the job queue and the proactive messages have their
  own modules, and a smoke test pins the surface. What is left is the order the
  modules are built in and the account use cases (delete, export, settings).
- **Run mode and public variables are read where they are used.** Every
  setting goes through `config.ts`, and a lint rule fails an adapter that reads
  the environment. The exceptions are `NODE_ENV`, read where it is used for
  cookie security, logging and the Prisma client, and the `NEXT_PUBLIC_*`
  variables, which the build inlines. Outside production `appConfig()` parses
  the environment on every call, so a test can change a variable.
- **Six web and mobile files still mirror each other**, about 385 lines:
  session, sign-in, account, the assistant chat, device dates and the messages
  provider. Each differs where the platform does (cookie or stored token, push
  registration, a Blob or a file URI). The 15 data hooks and the calendar, booking
  and price helpers both apps used to copy now live in `@lifedeck/client`.
- **Not every route is on the shared wrapper.** 80 of 114 route files go
  through `route()`, each group moved behind its own route tests. The rest are
  sign-in and the other routes that run before a session exists, OAuth
  redirects, webhooks, cron, the operator's read of the webhook counts and the
  public booking pages. The four OAuth
  redirects of a signed-in person share one guard, `browserCaller`, which
  sends a browser to a page instead of answering JSON; the two sign-in
  callbacks read the session themselves, to turn a guest into the account
  that signed in.

## Observability

- **Redaction cannot see a bare name inside an error message.** Emails, phone
  numbers, tokens and secret-named keys are caught by pattern, a log field
  that holds typed text (`title`, `notes`, `text` and the like) is replaced by
  its length, and inside an error string a quoted value or a Postgres
  `=(value)` is replaced by its length unless it reads as an identifier. A name
  a provider writes without quotes, or a one-word lowercase value in quotes,
  still goes through.
- **Only the assistant is exported as OpenTelemetry.** With
  `OTEL_EXPORTER_OTLP_ENDPOINT` set, every model step and tool call of a turn
  goes to the collector as one trace, under one span for the turn that says
  whether it ended well. HTTP requests and database queries are in Sentry only,
  sampled at 10%, and the turn's trace is not joined to the request's. A failed
  export is logged and dropped.
- **The audit trail is shown without its detail.** Settings, Security lists a
  person's newest 50 events by name and time, on the web and in the app. The
  metadata (which key, which reason) and the events of other accounts are read
  with SQL. No route outside
  `route()` knows who is calling and can still refuse them, except the four
  OAuth redirects, which answer a failure with a redirect and record nothing.
- **Every preview shares one database and production's other services.** The
  Preview environment runs on the `preview` branch of the production Neon
  project, emptied of user data, with a role that cannot change the schema.
  Migrations reach it only after they merge, so a pull request that adds one is
  not exercised on its preview. Redis, QStash, Stripe, Asaas, WhatsApp and email
  use the production credentials, and Google sign-in redirects to production.

## Billing

- **Rejected billing webhooks are counted, and read with a secret, not on a
  screen.** A bad signature answers 401, adds one to a per provider, per day
  counter in Redis (kept eight days) and raises a Sentry issue carrying that
  count, at most one per provider every ten minutes per instance.
  `GET /api/v1/internal/webhook-rejections` returns the eight days of both
  providers to a caller with `CRON_SECRET`; there is no admin role to put a
  screen behind. Nothing asks the provider whether it has paused its queue.

## Testing

- **The 95% gate covers logic and routes, not the screens.** The 30 Prisma
  files (run against Postgres by the integration suites instead), all 72 React
  components and the 30 pages are outside it; the components sit
  at about 11% line coverage and are exercised by the e2e suite. One route
  file, `auth/native`, is outside too. See [testing.md](./testing.md).
- **The OpenAPI document covers only what an API key can call.** 60 of 114
  route files are in it. The other 54 (session only, sign-in, OAuth redirects,
  webhooks, cron, the operator's read) are named with their reason in `openapi-inventory.test.ts`,
  which fails when a route is in neither place.
- **`pnpm audit` gates on high and critical only**, with two advisories
  ignored for a written reason. See [security.md](./security.md).
