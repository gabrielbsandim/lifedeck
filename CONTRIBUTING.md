# Contributing

Thanks for your interest in Lifedeck. This guide keeps the codebase consistent.

## Principles

- **Clean architecture.** Respect the dependency direction (see
  [docs/architecture.md](./docs/architecture.md)). Domain never imports a
  framework; use cases depend on ports, not concrete adapters.
- **Comment the _why_, not the _what_.** Code should read clearly through naming
  and small functions, so don't narrate what the code plainly does. Do add short
  inline comments for non-obvious intent, trade-offs, and edge cases; broader
  design intent lives in `docs/`.
- **English everywhere.** Code, comments-in-docs, commits, and identifiers.
- **Tests first-class.** New logic ships with tests; coverage stays >= 95%.

## Workflow

1. Branch from `main`: `feat/...`, `fix/...`, `chore/...`, `docs/...`.
2. Make the change with tests.
3. Run `pnpm check` (lint + boundaries + typecheck + format + coverage). It must pass.
4. For UI changes, complete the responsiveness checklist in the PR template.
5. Open a pull request describing the what and the why.
6. A new Prisma migration folder takes the next three-digit number, as
   `033_scheduled_job_dedup_key` follows `032_...`. Prisma replays folders in
   name order, so an unpadded or reused number runs out of order on a fresh
   database.

## Commit messages

Conventional Commits, short and imperative:

```
feat: add list sharing endpoint
fix: prevent duplicate task completion timestamp
docs: document i18n detection flow
```

Keep the subject as the whole message - no body required for small changes.

## Code style

- Prettier and ESLint are authoritative; do not hand-format around them.
- Imports use the `@/` alias for in-package modules (e.g. `@/shared/guard`) and
  the package name for cross-package imports (e.g. `@lifedeck/domain`). Do not use
  `./` or `../` relative paths.
- `kebab-case` filenames; `PascalCase` types/components; `camelCase` values.
- Prefer pure functions and explicit dependencies (constructor/parameter
  injection) over hidden singletons.

## Definition of done

- [ ] Tests added/updated and `pnpm check` is green.
- [ ] Public behavior reflected in `docs/` and, for API changes, in the OpenAPI doc.
- [ ] Comments explain intent/trade-offs, not what the code already says.
- [ ] Responsiveness checklist complete (UI changes).
