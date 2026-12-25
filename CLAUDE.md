# Life Deck

Entry point for coding agents. This file is loaded automatically; everything it
points at is read on demand, so read what the task actually needs and no more.

Turborepo monorepo. `apps/web` (Next.js) and `apps/mobile`, over
`packages/domain`, `application`, `infrastructure`, `client`, `ui`, `i18n`,
`config`. Clean architecture: domain imports no framework, use cases depend on
ports and not on concrete adapters.

## Read before writing code

| Task touches | Read |
|---|---|
| anything | [CONTRIBUTING.md](CONTRIBUTING.md), which owns code style, workflow and the definition of done |
| layering, a new package, a new port | [docs/architecture.md](docs/architecture.md) |
| a route or a payload | [docs/api.md](docs/api.md) |
| auth, session, tenancy | [docs/auth.md](docs/auth.md) and [docs/security.md](docs/security.md) |
| plans, entitlement, metering | [docs/billing.md](docs/billing.md) |
| a test, a threshold | [docs/testing.md](docs/testing.md) |
| UI | [docs/design-system.md](docs/design-system.md) |
| the assistant, WhatsApp, AI generation | [docs/assistant-chat.md](docs/assistant-chat.md), [docs/whatsapp.md](docs/whatsapp.md), [docs/ai-generation.md](docs/ai-generation.md) |
| recurrence or the calendar | [docs/recurrence.md](docs/recurrence.md), [docs/calendar.md](docs/calendar.md) |
| booking (public page, host screens, client data) | [docs/booking.md](docs/booking.md) |
| copy in more than one language | [docs/i18n.md](docs/i18n.md) |

`docs/v2-plan.md` through `v4-plan.md` are roadmap, not contract. Read one only
when the task is that milestone.

## Rules that hold without being looked up

- **`pnpm check`** is the gate: lint, boundaries, typecheck, format and coverage. It
  must pass before anything is called done. Coverage stays at or above 95%.
- **Never `./` or `../`.** `@/` for in-package imports, the package name across
  packages (`@lifedeck/domain`).
- **Comment the why, never the what.** Naming carries the what.
- **English everywhere**: code, comments, docs, identifiers and commit messages.
  This repo's log is English, and mixing languages in one log is the noise the
  rule exists to prevent.
- **Do not commit or push unless asked.** No AI attribution and no co-author in a
  commit.
- Commit format: Conventional Commits, subject only, no body for a small change.

## Naming

`kebab-case` filenames, `PascalCase` types and components, `camelCase` values.
Prefer pure functions and explicit dependency injection over hidden singletons.
