# API reference

Lifedeck exposes a versioned, white-label REST API under `/api/v1`. It is designed
to be consumed independently of the Lifedeck web UI.

- **Base URL:** `https://<your-host>/api/v1`
- **Format:** JSON only.
- **Envelope:** success responses are wrapped in `{ "data": ... }`; errors in
  `{ "error": { "code", "message", "details? } }`.
- **OpenAPI document:** `GET /api/v1/openapi`
- **Interactive reference:** `GET /docs` (rendered with Scalar).

## Conventions

| Concern        | Rule                                                              |
| -------------- | ----------------------------------------------------------------- |
| Identifiers    | UUID v4 strings.                                                  |
| Timestamps     | ISO 8601 UTC strings.                                             |
| Validation     | Request bodies are validated with Zod; failures return `422`.     |
| Errors         | Stable machine-readable `code` plus a human-readable `message`.   |
| Versioning     | The version is in the path (`/api/v1`). Breaking changes bump it. |

### Pagination

Collection endpoints that can grow without bound are cursor-paginated and
return a page envelope instead of a bare array:

```json
{ "data": [ /* items, newest first */ ], "nextCursor": "b64-opaque-or-null" }
```

- `?limit=` caps the page size (1-100, default 50; values above 100 are clamped).
- `?cursor=` continues from a previous response. Pass back the exact
  `nextCursor` string you received; treat it as opaque.
- A `null` `nextCursor` means the last page. Keep requesting with the returned
  cursor until it is `null` to read the whole collection.
- An invalid `limit` or `cursor` returns `422 VALIDATION_ERROR`.

Paginated endpoints: `GET /lists` (also accepts `?type=daily|standalone`) and
`GET /recurring-tasks`. Other collections (a list's tasks, members, share links,
notifications) are naturally bounded and return a plain `data` array.

## Authentication

The API accepts two credential types:

| Caller          | Credential                                   | How                                                       |
| --------------- | -------------------------------------------- | --------------------------------------------------------- |
| The Lifedeck web UI | Signed `HttpOnly` session cookie             | Set automatically on sign-in; carries full access.        |
| Third parties   | Personal **API key**                         | `Authorization: Bearer tk_live_...` or `X-API-Key: tk_live_...`. |

API keys are created from the **Developers** screen (`/developers`). The raw
secret (`tk_live_...`) is shown **once** at creation and never again - only a
SHA-256 hash is stored. Manage keys (create, list, revoke) under
`/api/v1/api-keys*`; those management endpoints require a session, so a key
cannot mint another key.

### Guest claim ticket

`POST /api/v1/auth/guest-claim` (session, Bearer or cookie) returns
`{ "data": { "ticket": "<uuid>" } }`, a single-use ticket valid for 10 minutes
that maps to the caller's guest id. Only a guest without an email gets one (422
`VALIDATION_ERROR` otherwise; 401 without a session; 429 rate limited; 503 when
Redis is down). The native app passes it as `ticket` to
`GET /api/v1/auth/google?platform=native` so the Google callback carries the
guest's lists to the Google account. `ticket` is ignored without
`platform=native` and when malformed. A successful claim revokes the sessions
issued before it. See [auth.md](./auth.md#carrying-a-guest-over-on-native).

### Password reset

Both routes are unauthenticated, take JSON, and are rate limited per email plus
IP and per email alone (8 requests per 5 minutes each).

| Route | Body | Answer |
| --- | --- | --- |
| `POST /api/v1/auth/forgot-password` | `{ email }` | `200 { data: { sent: true } }`, identical for an unknown address. `422` only for a malformed email. |
| `POST /api/v1/auth/reset-password` | `{ email, code, newPassword }` (`code` is 6 digits, `newPassword` 8 to 200 characters) | `200 { data: user, token }` and the session cookie, like `/auth/sign-in`. A wrong, used or expired code answers `422 VALIDATION_ERROR` with one generic message. |

Native clients read `token` from the body and store it; every earlier session is
revoked by the reset. See [auth.md](./auth.md#password-reset).

### Scopes

Each key is restricted to an explicit set of scopes. A request to a resource
endpoint that the key is not scoped for returns `403 FORBIDDEN`.

| Scope            | Grants                                              |
| ---------------- | --------------------------------------------------- |
| `tasks:read`     | Read tasks, daily boards, list tasks.               |
| `tasks:write`    | Create, update, reorder tasks.                      |
| `lists:read`     | Read lists.                                          |
| `lists:write`    | Create, rename, delete lists; invite; share.        |
| `analytics:read` | Read completion analytics.                          |
| `booking:read`   | Read the booking setup, clients, bookings and video call accounts. |
| `booking:write`  | Edit the booking page, services, hours, clients; book, approve, cancel, move; book a weekly series; disconnect a Zoom, Teams or Meet account. |

The session cookie is implicitly granted every scope.

### Rate limiting

API-key requests are rate limited **per key** (sliding window, 60 requests per
60 seconds by default). Cookie-authenticated (first-party UI) traffic is rate
limited **per user** under a looser session window (240 requests per 60
seconds), and AI list generation carries a tight **per-user** throttle (6
requests per 60 seconds) on top of that. The unauthenticated
`GET /shared/{token}` and `POST /vitals` are limited **per IP** (60 requests per
60 seconds). The public booking routes have their own limits: slot lookups 60
per minute per IP, booking requests 5 per 10 minutes per IP and per client
email (see [booking.md](booking.md)). Responses carry `X-RateLimit-Limit`,
`X-RateLimit-Remaining`, and `X-RateLimit-Reset`; exceeding any window returns
`429 RATE_LIMITED`. Rate limiting is backed by Upstash Redis and is a no-op when
`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` are unset (local dev).

### Cross-origin (CORS)

The route groups an API key can call (`tasks`, `lists`, `subtasks`,
`recurring-tasks`, `habits`, `daily`, `calendar`, `booking`, `shared`,
`analytics`), plus `health` and `openapi`, answer cross-origin requests:
preflight `OPTIONS` returns `204` and responses carry
`Access-Control-Allow-Origin: *` with `Authorization`, `Content-Type`, and
`X-API-Key` allowed. First-party routes (sign-in, sessions, account, billing,
webhooks, cron) send no cross-origin header at all. Credentials are **not**
allowed (`Access-Control-Allow-Credentials` is never sent), so a browser app on
another origin authenticates with an API key in a header. The first-party session
cookie is `SameSite=Lax` and only works same-origin, by design.

### Quickstart

```bash
# Create a list with a scoped key
curl -X POST https://<your-host>/api/v1/lists \
  -H "Authorization: Bearer tk_live_xxx" \
  -H "Content-Type: application/json" \
  -d '{ "title": "Launch", "type": "standalone" }'

# Add a task to it
curl -X POST https://<your-host>/api/v1/tasks \
  -H "X-API-Key: tk_live_xxx" \
  -H "Content-Type: application/json" \
  -d '{ "listId": "<list-id>", "title": "Draft announcement" }'
```

## Single source of truth

The OpenAPI document at `GET /api/v1/openapi` is **generated from the same Zod
schemas the server validates against** (via `@asteasolutions/zod-to-openapi`),
so request/response shapes in `/docs` cannot drift from runtime behavior.

## Error codes

Use cases raise an `ApplicationError` (or a domain `DomainError`) carrying a
`code`. `handleError` maps the code to a status through one table in
`apps/web/src/server/api/respond.ts`; a code missing from the table is a 500.

| HTTP | `code`                 | Meaning                                         |
| ---- | ---------------------- | ----------------------------------------------- |
| 400  | `MALFORMED_JSON`       | The request body is not JSON.                   |
| 401  | `UNAUTHORIZED`         | Missing or invalid credentials.                 |
| 403  | `FORBIDDEN`            | The caller may not change this resource.        |
| 403  | `REGISTRATION_REQUIRED` | A guest asked for an AI feature; it needs an account. |
| 404  | `NOT_FOUND`            | The requested resource is missing.              |
| 409  | `SLOT_TAKEN`           | Another booking took the slot first.            |
| 422  | `VALIDATION_ERROR`     | Request payload failed validation.              |
| 422  | `UNSUPPORTED_ACCOUNT`  | The provider account cannot host calls.         |
| 429  | `QUOTA_EXCEEDED`       | AI usage limit reached; `details` has the window. |
| 429  | `MODEL_RATE_LIMITED`   | The model provider is rate limiting; retry.     |
| 429  | `RATE_LIMITED`         | Too many requests.                              |
| 502  | `MODEL_OUTPUT_INVALID` | The model answered with something unusable.     |
| 503  | `MEDIA_UNAVAILABLE`    | No model is configured for audio or images.     |
| 503  | `SERVICE_UNAVAILABLE`  | A dependency (Redis) is down.                   |
| 500  | `INTERNAL_ERROR`       | Unexpected server error.                        |

## Endpoint examples

### `GET /api/v1/health`

Health probe. Aggregates each component (database, and cache when configured);
returns `200` when healthy and `503` when the overall status is `down`. The
`/status` page renders this report.

```json
{
  "data": {
    "status": "ok",
    "checkedAt": "2026-06-23T10:00:00.000Z",
    "version": "6df0f02",
    "components": [
      { "name": "database", "status": "up", "latencyMs": 12 },
      { "name": "cache", "status": "up", "latencyMs": 8 }
    ]
  }
}
```

### `POST /tasks`

Create a task.

```http
POST /api/v1/tasks
Content-Type: application/json

{ "listId": "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", "title": "Send invites" }
```

`201 Created`

```json
{
  "data": {
    "id": "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
    "listId": "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed",
    "title": "Send invites",
    "status": "pending",
    "observation": null,
    "assigneeId": null,
    "createdAt": "2026-06-21T10:00:00.000Z",
    "completedAt": null
  }
}
```

The full surface (lists, tasks, recurring tasks, sharing, members, analytics,
notifications, AI generation, auth, account settings (profile, password,
timezone, carry-over, data export) and API keys) is documented in the live
OpenAPI document. Browse it interactively at `/docs`; every entry is generated from the
Zod DTOs, so `/docs` stays authoritative.

## Route guards

An authenticated route goes through `route(request, guard, handler)`
(`apps/web/src/server/api/route.ts`), which applies the same order everywhere:
feature flag (404 when off), caller, plan entitlement, handler, and one mapping
of any thrown error. It also runs the handler inside the request context, so
its log lines carry the request id.

- `auth: '<scope>'` accepts an API key with that scope or a session.
- `auth: 'session'` accepts a session only, for what a key must never reach.

The booking host routes use it today, through `hostBookingRoute`. The other
groups still repeat the sequence inline and move over one group at a time, each
behind its own route tests (see `docs/known-limitations.md`).
