# 0001. Clean architecture in a monorepo

## Context

Lifedeck has two clients (Next.js and Expo), a public API and an assistant
that all act on the same tasks, habits and bookings. The risk was the usual
one: rules written inside route handlers, then copied to the second client.

## Decision

Each layer is a workspace package. `domain` has no dependency, `application`
holds use cases as `makeXxx(deps)` factories over ports, `infrastructure` holds
the adapters, and `apps/web/src/server/container.ts` is the only place that
wires them. Lint enforces the direction of imports
(`packages/config/eslint/boundaries.mjs`), and dependency-cruiser checks the
resolved graph and its cycles (`.dependency-cruiser.cjs`).

## Consequences

- A use case is tested with in-memory ports in milliseconds, which is what
  makes a 95% gate affordable on the two inner packages.
- The assistant's tools are thin calls to the same use cases the REST API
  uses, so a rule fixed once is fixed for the UI, the API and the model.
- Packages are consumed through `dist`, so a change in an inner package needs
  a build before an outer one sees it. Turborepo hides most of that cost.
- More files and more indirection than a single Next.js app. For a CRUD screen
  it is overhead; it pays back where a rule has three callers.
- The composition root grew to about 1,500 lines. It is only wiring, but it is
  the price of having one place for it.
