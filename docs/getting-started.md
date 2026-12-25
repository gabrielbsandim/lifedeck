# Getting started

## Prerequisites

- **Node.js >= 24** (`.nvmrc` pins the major version; run `nvm use`).
- **pnpm >= 9** (`corepack enable` activates the version pinned in `package.json`).
- A **Neon** Postgres database (free tier is enough).
- A **Resend** account for transactional email (optional in development).

## Install

```bash
corepack enable
pnpm install
cp .env.example .env
```

Fill in `.env`. The minimum to boot the UI is `AUTH_SECRET`; the database is only
required once you exercise persistence-backed endpoints.

## Run

```bash
pnpm dev            # all apps in watch mode via Turborepo
```

The web app is served at http://localhost:3000. The API lives under
`/api/v1`, and interactive API docs render at `/docs`.

## Database

The Prisma schema lives in `packages/infrastructure/prisma/schema.prisma`.

```bash
pnpm --filter @lifedeck/infrastructure db:generate   # regenerate the client
pnpm --filter @lifedeck/infrastructure db:migrate     # create/apply a dev migration
pnpm --filter @lifedeck/infrastructure db:studio      # open Prisma Studio
```

## Quality gates

These mirror CI exactly. Run them before pushing.

```bash
pnpm lint            # ESLint across every package
pnpm boundaries      # layer boundaries and import cycles
pnpm typecheck       # tsc --noEmit across every package
pnpm test            # Vitest (unit)
pnpm test:coverage   # Vitest with the 95% coverage threshold
pnpm format:check    # Prettier verification
pnpm check           # everything above, in one command
```

## Deployment (Vercel + Neon)

1. Import the repository on Vercel and set the project **root directory** to `apps/web`.
2. Add the environment variables from `.env.example` to the Vercel project.
3. Provision Neon (directly or via the Vercel Marketplace) and set `DATABASE_URL`.
4. The build runs `next build`; `prisma generate` runs automatically on install.

## Workspace layout

| Path                       | Package                  | Responsibility                       |
| -------------------------- | ------------------------ | ------------------------------------ |
| `apps/web`                 | `@lifedeck/web`            | UI + REST API + composition root     |
| `apps/mobile`              | `@lifedeck/mobile`         | Expo client of `/api/v1`             |
| `packages/domain`          | `@lifedeck/domain`         | Entities, value objects, errors      |
| `packages/application`     | `@lifedeck/application`    | Use cases, ports, DTOs               |
| `packages/infrastructure`  | `@lifedeck/infrastructure` | Prisma, Resend, adapters             |
| `packages/client`          | `@lifedeck/client`         | Typed API transport and contracts    |
| `packages/ui`              | `@lifedeck/ui`             | Design system                        |
| `packages/i18n`            | `@lifedeck/i18n`           | Locale detection + messages          |
| `packages/config`          | `@lifedeck/config`         | Shared tooling presets               |
