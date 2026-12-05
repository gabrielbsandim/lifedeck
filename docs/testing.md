# Testing

Lifedeck enforces a **95% coverage gate from day one**, applied per package.

## Tooling

- **Runner:** Vitest.
- **Coverage:** v8 provider, thresholds defined in `@lifedeck/config/vitest/base`.
- **DOM:** `jsdom` + Testing Library for `@lifedeck/ui` and `apps/web`.

The shared `createVitestConfig` factory sets a 95% threshold for lines,
functions, branches, and statements. Each package extends it and can adjust the
coverage include/exclude globs.

## Conventions

- Tests are colocated next to the code: `task.ts` -> `task.test.ts`.
- Name the suite after the unit under test; describe behavior, not implementation.
- Prefer real collaborators from the same layer; replace I/O ports with fakes
  (`InMemoryTaskRepository`, `FixedClock`, `SequentialIdGenerator`).
- Outside the application package the fakes come from
  `@lifedeck/application/testing`, never from the main entry. The four
  in-memory adapters production falls back to when Redis is not configured
  (conversation store, turn lock, pending actions, pairing guesses) are not
  fakes: they live in `application/src/fallback`, under the coverage gate.

## What is excluded from coverage

Coverage measures logic, not wiring. The following are intentionally excluded:

- Barrel files (`index.ts`) and pure type files.
- Static data (translation catalogs).
- Adapters that need a live database (`PrismaTaskRepository`, `prisma-client`).
  The integration suites below run them against Postgres instead.
- The composition root (`container.ts`) and the OpenAPI document.

### What the 95% does and does not cover

The gate is per package and applies to the files each `vitest.config.ts`
includes. Read it as "95% of the logic", not "95% of the repository":

- `domain` and `application`: everything.
- `infrastructure`: everything except the 30 Prisma files listed by name in
  its config. Every adapter that talks to a provider over the network is inside
  the gate, tested against a stubbed `fetch` or SDK.
- `apps/web`: `src/lib`, `src/server`, the route files and every React
  component under `src/components`. The pages (`page.tsx`) are outside the
  gate and are exercised by the e2e suite.

Outside the gate, three other nets exist: 10 integration suites against a real
Postgres (`pnpm --filter @lifedeck/infrastructure test:integration`), the
Playwright e2e suite (`pnpm --filter @lifedeck/web test:e2e`), both in CI, and
the assistant evals against real models, which run on demand, except the
safety suite, which also runs weekly
([assistant-evals.md](./assistant-evals.md)).

## Layer-by-layer

| Layer          | Style                         | Notes                                  |
| -------------- | ----------------------------- | -------------------------------------- |
| domain         | Pure unit                     | No mocks needed.                       |
| application    | Unit with in-memory ports     | Fakes injected through the factory.    |
| infrastructure | Unit (mappers) + integration  | Mappers unit-tested; 10 Postgres suites, every Prisma class in one.|
| ui             | Component (Testing Library)   | Behavior and accessibility roles.      |
| web            | Unit (server helpers)         | Route logic lives in `src/server`.     |

## Running

```bash
pnpm test                 # all packages, no coverage
pnpm test:coverage        # all packages with the 95% gate
pnpm --filter @lifedeck/domain test:coverage   # a single package
```

## Responsiveness checks

Every screen change must be validated at the breakpoints listed in
[design-system.md](./design-system.md). The PR template includes a responsiveness
checklist that must be ticked for any UI change.
