# Architecture

Lifedeck follows **clean architecture**. Dependencies point inward: outer layers
know about inner layers, never the reverse. Each layer is an isolated workspace
package, so the boundary is enforced by the dependency graph itself, not by
convention.

Two checks in `pnpm check` and CI hold the same rule from the other side. Lint
(`packages/config/eslint/boundaries.mjs`) reads the text of each import, in the
editor. `pnpm boundaries` (`.dependency-cruiser.cjs`) reads the file each import
resolves to, so it also catches a dynamic `import()`, an `@/../..` path that
leaves its package, and import cycles.

The domain may import only itself. The application may import the domain and
`zod`. In `apps/web`, `@lifedeck/infrastructure` is importable only from
`src/server` (the composition root) and from webhook routes, which use its pure
signature and payload functions. Relative imports are lint errors everywhere, and
the test fakes of `@lifedeck/application/testing` in shipped code fail both.

Violations older than the check are listed one by one in
`.dependency-cruiser-known-violations.json`; anything not listed there fails.
The list only shrinks: after fixing one, run
`pnpm boundaries --baseline --baseline-mode shrink-only`.

```
┌──────────────────────────────────────────────────────────────┐
│  apps/web  (Next.js: UI, REST API, composition root)          │
│  packages/ui  ·  packages/i18n                                 │
│      │ depends on                                              │
│      ▼                                                          │
│  packages/infrastructure  (Prisma, Neon, Resend, adapters)     │
│      │ implements the ports declared in                        │
│      ▼                                                          │
│  packages/application  (use cases, ports, DTOs, mappers)       │
│      │ depends on                                              │
│      ▼                                                          │
│  packages/domain  (entities, value objects, domain errors)     │
│      (zero runtime dependencies)                               │
└──────────────────────────────────────────────────────────────┘
```

## Layers

### `@lifedeck/domain`

Pure business model. Entities (`Task`), value objects (`Email`,
`TaskStatus`), domain errors, and invariants. No framework imports, no I/O, no
`zod`. Everything here is synchronous and deterministic, which makes it trivial
to test.

### `@lifedeck/application`

Orchestrates the domain to fulfil use cases. A use case is a factory
(`makeCreateTask`) that receives its dependencies as **ports** (interfaces such
as `TaskRepository`, `Clock`, `IdGenerator`, `UnitOfWork`) and returns a single
async function. Input is validated with `zod` DTOs; output is mapped to plain
view objects. The application layer never imports Prisma, Next, or Resend.

Multi-write flows (auto carry-over, bring-to-today, invite, join, reorder,
registration) wrap their writes in `unitOfWork.run(...)` so they commit
atomically. The port is deliberately minimal (`run<T>(work) => Promise<T>`);
side effects such as sending email stay **outside** the transaction.

### `@lifedeck/infrastructure`

Concrete adapters that **implement** the application ports: `PrismaTaskRepository`,
`SystemClock`, `UuidGenerator`, `ResendEmailSender`. This is the only layer that
talks to the database, the clock, the network, or the file system.

`PrismaUnitOfWork` implements the `UnitOfWork` port with `prisma.$transaction`.
Repositories receive a transactional proxy of the Prisma client
(`createTransactionalClient`) backed by `AsyncLocalStorage`: inside a
`unitOfWork.run`, every repository call is transparently routed to the active
transaction client, so the repositories themselves stay transaction-unaware.

### `apps/web`

The delivery mechanism. Next.js App Router renders the UI and exposes the
white-label REST API. The **composition root** (`src/server/container.ts`) is the
single place where concrete adapters are wired into use cases. Route handlers stay
thin: parse the request, call a use case, map errors to HTTP.

Configuration has one reader. `src/server/config.ts` parses the environment with
zod into a typed object; the root hands each adapter the slice it needs, and
helpers outside the container call `appConfig()`. Adapters in
`@lifedeck/infrastructure` take settings as arguments, and a lint rule in that
package fails any read of the environment.

### Supporting packages

- `@lifedeck/ui` - framework-level design system (React + Tailwind + Framer Motion).
- `@lifedeck/i18n` - locale detection and message catalogs.
- `@lifedeck/config` - shared tsconfig, ESLint, and Vitest presets.

## Clients

Business logic lives in framework-agnostic packages, not in the web app, so
both clients run on it.

| Layer | Web (`apps/web`) | Mobile (`apps/mobile`, Expo) |
| ----- | --- | --------------- |
| `@lifedeck/domain`, `@lifedeck/application` | shared | shared (types and pure logic, no DOM) |
| `@lifedeck/i18n` | shared | shared |
| `@lifedeck/client` | typed transport for `/api/v1`, data hooks, calendar, booking and price helpers | same code, its own transport |
| REST API `/api/v1` | served and consumed | consumed |
| `@lifedeck/ui` | yes (Tailwind + DOM) | no, the mobile app owns its React Native UI |

The mobile app is a client of the API. A data hook is written once in
`@lifedeck/client` as a factory (`createListsHooks(deps)`) and each app wires
it in a three-line file with its own transport and its own query hooks. The
package never imports React or the query library at run time: Metro resolves
an import from the importing package's own `node_modules`, and a second copy
of React breaks hooks. `pnpm boundaries` fails such an import; types are fine. What is still mirrored between the apps is in
[known limitations](./known-limitations.md).

## Dependency rule in practice

A use case depends on a `TaskRepository` interface, not on Prisma. Tests inject
`InMemoryTaskRepository`; production injects `PrismaTaskRepository`. Swapping the
database, the email provider, or even the web framework touches only the
infrastructure and composition layers - the domain and application code never
changes.

## Imports & build

Every package builds with **tsup** to `dist/` (ESM + type declarations) and is
consumed through its package name. Internal modules are imported with the `@/`
alias (mapped to each package's `src/`), never with `./` or `../`. tsup resolves
`@/` at build time, so the published `dist/` is fully portable. The Next.js app
consumes the built packages directly (no `transpilePackages`).

## Naming conventions

- Files: `kebab-case.ts`; React components: `kebab-case.tsx` exporting `PascalCase`.
- Imports: `@/...` within a package, `@lifedeck/<pkg>` across packages.
- Types and classes: `PascalCase`. Functions and variables: `camelCase`.
- Use-case factories are named `makeXxx` and return a verb-named function.
- Prisma models are `PascalCase` singular; tables are `snake_case` plural via `@@map`.

## Testing strategy

Every package owns its tests and a 95% coverage gate (see [testing.md](./testing.md)).
Because the domain and application layers have no I/O, they reach full coverage
with fast, deterministic unit tests. Infrastructure adapters that require a live
database are excluded from the unit coverage gate. Six integration suites run
the migrations and the riskiest queries against a real Postgres in CI; most
Prisma repositories still have none (see
[known limitations](./known-limitations.md)).
