# Lifedeck

[![Next.js](https://img.shields.io/badge/Next.js-16%20App%20Router-black.svg?logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB.svg?logo=react&logoColor=black)](https://react.dev/)
[![Expo](https://img.shields.io/badge/Expo-SDK%2057-000020.svg?logo=expo&logoColor=white)](https://expo.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-6-2D3748.svg?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![Coverage Gate](https://img.shields.io/badge/Coverage%20Gate-95%25-brightgreen.svg)](./docs/testing.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**A shareable, multilingual task and checklist platform engineered with strict Clean Architecture.**

Lifedeck combines daily planning, shareable checklists, habits, a calendar, a booking page and an AI assistant that acts on all of it, in the app and on WhatsApp. Web, mobile and a versioned REST API share the same use cases.

**Live:** [www.lifedeck.com.br](https://www.lifedeck.com.br)

---

## Standout Features

- **Frictionless Guest Onboarding:** Start organizing immediately by entering a name. Upgrade to a permanent account anytime (Email/Password with code verification or Google OAuth) without losing state.
- **Time-Zone & Civil Day Aware:** Daily boards, morning digests, and streak counters strictly honor the user's local civil day, auto-detected from the browser and manually overridable.
- **AI Assistant:** Chat in the app or on WhatsApp to create and complete tasks, lists and habits in natural language. Third-party text is fenced before the model reads it, destructive tools need a confirmation the server enforces, every turn is bounded in time and tokens, and three eval suites run against real models ([results](./docs/assistant-evals.md)).
- **Sharing & Collaboration:** Invite team members with granular permissions or publish read-only public links; shared boards refresh every 10 seconds while open.
- **White-Label REST API (`/api/v1`):** an OpenAPI 3.1 document rendered with Scalar for the public surface (tasks, lists, habits, sharing, API keys). It covers 50 of the 112 route paths; the app-only routes (assistant, booking, billing, calendar) are not in it yet.
- **Six Locales:** English, Portuguese, Spanish, French, German and Italian, negotiated via `Accept-Language`, with a parity test that fails when a key is missing in any of them.
- **Cross-Platform Parity:** Web client (Next.js 16) and mobile client (Expo SDK 57 / React Native) consuming the same domain use cases and API contracts.

---

## Clean Architecture Monorepo

Lifedeck is organized as a **pnpm + Turborepo monorepo** with strict inward dependency rules:

```
lifedeck/
├── apps/
│   ├── web/                   # Next.js 16 (App Router): UI, Server Actions, REST API (/api/v1)
│   └── mobile/                # Expo SDK 57 / React Native 0.86: Thin client consuming /api/v1
├── packages/
│   ├── domain/                # Pure entities, value objects, domain errors (0 external dependencies)
│   ├── application/           # Use cases, ports (interfaces), Zod DTOs; test fakes under /testing
│   ├── infrastructure/        # Prisma 6 repositories, Redis, AI SDK runner and evals, email, WhatsApp
│   ├── client/                # Shared typed API transport & request/response contracts
│   ├── ui/                    # Shared design system (React 19 + Tailwind CSS 4 + Framer Motion)
│   ├── i18n/                  # Typed SSR message catalogs (en, pt, es, fr, de, it) and detection logic
│   └── config/                # Shared tsconfig, ESLint, Prettier, and Vitest presets
└── docs/                      # In-depth architectural, API, and deployment documentation
```

```mermaid
flowchart TD
  web["apps/web<br/>UI, REST API, composition root"]
  mobile["apps/mobile<br/>Expo client of /api/v1"]
  infra["packages/infrastructure<br/>Prisma, Redis, AI SDK, email, WhatsApp"]
  app["packages/application<br/>use cases, ports, DTOs"]
  domain["packages/domain<br/>entities, value objects"]
  client["packages/client<br/>typed API transport"]
  web --> infra
  web --> app
  web --> client
  mobile --> client
  mobile --> app
  infra --> app
  app --> domain
```

> **Dependency Inversion:** `domain ← application ← infrastructure ← apps/web`. The `domain` layer has zero framework or database dependencies. Lint and dependency-cruiser enforce it: the domain may import only itself, the application only the domain and `zod`, and the web app reaches adapters only through `src/server` ([lint rules](./packages/config/eslint/boundaries.mjs), [graph rules](./.dependency-cruiser.cjs)).

---

## Tech Stack Overview

| Layer | Technologies |
| :--- | :--- |
| **Web Frontend** | Next.js 16 (App Router), React 19, TypeScript, TanStack Query |
| **Styling & Motion** | Tailwind CSS 4, Framer Motion, custom accessible design tokens |
| **Backend & API** | Next.js Route Handlers, REST `/api/v1`, Zod schema validation, OpenAPI + Scalar |
| **Persistence** | Prisma 6 + Neon Serverless PostgreSQL |
| **Email** | Resend with typed transactional templates |
| **Mobile Client** | Expo SDK 57, React Native 0.86, Expo Router, NativeWind |
| **AI** | Vercel AI SDK, OpenAI and Google Gemini, model evals with real calls |
| **Testing & Quality** | Vitest + Testing Library (**95% coverage CI gate** over domain, application and the listed adapters), Postgres integration tests, Playwright e2e |
| **Hosting** | Vercel (Web & API), Neon (Database) |

---

## Getting Started

### Prerequisites

- **Node.js:** `>= 24.0.0`
- **pnpm:** `>= 9.0.0` (activate via `corepack enable`)

### 1. Web Application & API Setup

```bash
# Install dependencies across all workspaces
pnpm install

# Configure environment variables
cp .env.example .env

# Launch local development server (http://localhost:3000)
pnpm dev
```

### 2. Mobile App Setup (Expo)

```bash
cd apps/mobile

# Set API URL in local env
cp .env.example .env

# Start Expo development server (requires development build for native modules)
pnpm start
```

---

## Quality Gates & Verification

Every pull request must pass the automated quality pipeline:

```bash
pnpm lint              # Run ESLint 9 across all packages
pnpm boundaries        # Check layer boundaries and import cycles
pnpm typecheck         # Verify TypeScript strict compliance
pnpm test              # Run unit tests
pnpm test:coverage     # Verify test suite passes the 95% coverage gate
pnpm check             # Full CI parity check (lint + boundaries + typecheck + format + coverage)
```

---

## Documentation Index

- [Getting Started](./docs/getting-started.md) and [Configuration & Environment](./docs/configuration.md)
- [Architecture & Layers](./docs/architecture.md) and the [decision records](./docs/decisions/)
- [Known Limitations](./docs/known-limitations.md)
- [API Reference & OpenAPI](./docs/api.md)
- [Authentication](./docs/auth.md) and [Security Model](./docs/security.md)
- [Testing Philosophy & Fakes](./docs/testing.md)
- Assistant: [in-app chat and guards](./docs/assistant-chat.md), [WhatsApp](./docs/whatsapp.md), [eval results](./docs/assistant-evals.md), [AI list generation](./docs/ai-generation.md)
- Product areas: [billing](./docs/billing.md), [calendar](./docs/calendar.md), [recurrence](./docs/recurrence.md), [booking](./docs/booking.md)
- [Design System Tokens](./docs/design-system.md) and [Internationalization](./docs/i18n.md)
- [Mobile Architecture](./docs/mobile.md) and [Mobile Release](./docs/mobile-release.md)
- [Contributing Guide](./CONTRIBUTING.md)

---

## License

[MIT](./LICENSE) © Gabriel Sandim
