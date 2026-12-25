# Billing and subscriptions

Status: implemented (V2-3). Two payment gateways behind a single port, routed by
market: Asaas in Brazil (native Pix, card, NF-e) and Stripe
internationally (USD). The feature is flag-gated behind `FEATURE_BILLING` (and the
master `FEATURES_V2`). The signed webhooks are the source of truth for subscription
state; the client redirect is never trusted. This page records the entities, the
port, the gateways, entitlement resolution, and the env vars.

## Domain

- `Subscription` (`packages/domain/src/entities/subscription.ts`): `userId`, `plan`,
  `status`, `provider`, `providerRef`, `currentPeriodEnd`. `isActive(now)` gates
  entitlement resolution.
- `SubscriptionStatus` (`packages/domain/src/value-objects/subscription-status.ts`):
  `trialing` | `active` | `past_due` | `canceled`.
- `PaymentProvider` (`packages/domain/src/value-objects/payment-provider.ts`):
  `asaas` | `stripe`.
- `Plan` (`packages/domain/src/value-objects/plan.ts`): `free` | `pro` | `premium`,
  config not a table. It holds the catalog (entitlements plus the 5-hour and weekly
  credit quota per plan) via the pure functions `entitlementsForPlan`, `planGrants`,
  and `quotaForPlan`. `Entitlement`
  (`packages/domain/src/value-objects/entitlement.ts`): `calendarSync`,
  `whatsappAssistant`, `premiumModel`.

The plan catalog: free grants `whatsappAssistant` (a taster), pro adds
`calendarSync`, premium adds `premiumModel`.

## Application

`PaymentGateway` (`packages/application/src/ports/payment-gateway.ts`) is the single
abstraction over both gateways: `parseWebhook(rawBody, signature)` and
`cancelSubscription(providerRef)`, plus a `provider` tag. A webhook normalizes into
a `SubscriptionEvent` (`providerRef`, `userId`, `plan`, `status`,
`currentPeriodEnd`), so the use cases never know which gateway served a charge.
Opening a checkout differs per market, so each side extends the port:
`HostedCheckoutGateway` (`startCheckout`, Stripe) and `LocalPaymentGateway` (the
in-app Pix and card calls, Asaas).
`SubscriptionRepository`
(`packages/application/src/ports/subscription-repository.ts`): `save`, `findByUser`,
`findByProviderRef`.

Use cases (`packages/application/src/use-cases/`):

- `startCheckout` opens the hosted Stripe checkout for the international market.
- `startLocalCheckout` creates the Asaas subscription for Brazil, by Pix or card,
  inside our own UI.
- `handleSubscriptionWebhook` parses the provider event and does an idempotent
  create or update of the subscription. When the event carries a reference (Asaas,
  whose webhook is only token-authenticated), a subscription is created only if that
  reference matches a `CheckoutIntent` persisted at checkout time, so a forged event
  cannot grant a plan to an arbitrary user. Stripe events carry no reference and stay
  trusted by their signature.
- `resolvePlanFromSubscription` returns the highest-value active plan across the
  user's subscriptions (via `listByUser`), falling back to the default `free` plan.
  Looking across all rows, not just the latest, keeps a user correctly served if an
  upgrade opened a second subscription before the first was canceled.
- `getSubscription` returns the user's current subscription view (plan, status,
  provider, `currentPeriodEnd`, `cancelAtPeriodEnd`) for the billing screen,
  preferring a still-live subscription over a stale canceled one.
- `cancelSubscription` cancels every live subscription at its provider and flips the
  local `cancelAtPeriodEnd` flag; access stays until `currentPeriodEnd`. A `past_due`
  subscription can be canceled too (to stop dunning); when the only rows are already
  `canceled` it throws `NotFoundError`.

Cancellation keeps the period already paid for. Stripe honors `cancel_at_period_end`
natively; Asaas has no such concept and its `DELETE /v3/subscriptions` removes the
subscription at once, so a `SUBSCRIPTION_DELETED` webhook could otherwise revoke a
paid period immediately. To prevent that, `Subscription.isActive` grants access to a
`canceled` subscription while `cancelAtPeriodEnd` is set and `currentPeriodEnd` is in
the future, and the webhook handler preserves the paid-through date on a scheduled
cancel. An involuntary cancellation (refund, chargeback) carries no such flag and
revokes access immediately.

### Pro trial

A first time Pro subscriber gets 7 days free (`PRO_TRIAL_DAYS`, `trialDaysFor`
in `packages/domain/src/value-objects/plan.ts`). "First time" means no
subscription row at all, canceled ones included, so cancel and resubscribe
cannot farm trials; Premium never has one. The checkout use cases compute
`trialDays` and pass it to the gateway:

- Stripe sets `subscription_data[trial_period_days]`; the subscription webhooks
  report `trialing` and then `active` on their own.
- Asaas has no trial, so the first `nextDueDate` moves to the trial end. No
  webhook arrives before that charge, so `startLocalCheckout` stores the
  subscription as `trialing` with `currentPeriodEnd` at the trial end, and the
  first `PAYMENT_CONFIRMED` flips the same row to `active`. A refused or unpaid
  first charge turns it `past_due`. On Pix nothing is shown today: Asaas sends
  the charge to the customer's email, which a guest without email never gets.

The web plans page shows the offer when `GET /billing/subscription` returns
`null` (or to a visitor not signed in yet).

Plan upgrades and downgrades still go through a new checkout rather than a mutate
call. The normalized `SubscriptionEvent` also carries an optional
`cancelAtPeriodEnd`, so Stripe's `cancel_at_period_end` flows back into local state.
A still-active event without a period end (Stripe's `checkout.session.completed`)
never overwrites a renewal date a `subscription.*` event already stored, since
providers do not guarantee event ordering.

## Gateways

- `AsaasPaymentGateway` (`packages/infrastructure/src/billing/asaas-payment-gateway.ts`):
  a subscription created directly (`POST /v3/subscriptions`), by Pix or card.
  `externalReference` carries `userId|plan|interval`. Subscriptions opened by the
  hosted payment link this replaced carry the same reference, so the webhook treats
  them alike. The webhook is authenticated by an `asaas-access-token`
  header (timing-safe compare), maps `PAYMENT_*` / `SUBSCRIPTION_DELETED` events
  onto the normalized shape, and echoes the `externalReference` back so the handler
  can cross-check it against a stored `CheckoutIntent`.
- `StripePaymentGateway` (`packages/infrastructure/src/billing/stripe-payment-gateway.ts`):
  a Checkout Session (`mode: subscription`), with `userId` and `plan` carried in the
  subscription metadata. The webhook is verified with an HMAC-SHA256 signature over
  the raw body. Both webhooks are idempotent. A delivery that fails verification
  is answered `401 UNAUTHORIZED`, so the provider retries and alerts (Asaas pauses
  the queue after 15 consecutive failures and keeps the events for 14 days). An
  authentic event the app does not act on is acknowledged with 200.

## Entitlement resolution

`EntitlementService` (`packages/application/src/ports/entitlement-service.ts`,
`for(userId)`) returns the user's plan plus its entitlements. The implementation
`PlanEntitlementService`
(`packages/infrastructure/src/entitlements/plan-entitlement-service.ts`) takes a
`PlanResolver`, wired in the container to `resolvePlanFromSubscription`, so real
entitlements flow from the active subscription. The same data surfaces on the client
through the session, and `requireFeature` / `requireEntitlement` guards sit alongside
`requireScope` in the route handlers.

## Credit metering

A guest spends no credit. `consumeCredits` refuses a guest before it reads the
meter (`RegistrationRequiredError`, HTTP `403` with code
`REGISTRATION_REQUIRED`), because a guest account costs nothing to make and
each one would start with a full quota. The chat shows a card that opens account
creation; registering keeps everything the guest already added.

AI usage is metered in cost-weighted credits across two rolling windows: a 5-hour
window and a weekly window. Each operation has a credit weight in
`packages/domain/src/value-objects/ai-operation.ts` (`assistantText` and
`listGeneration` = 1, `audioTranscription` and `imageVision` = 2, `assistantPro`
= 6). `consumeCredits` (`packages/application/src/use-cases/consume-credits.ts`)
resolves the plan quota and calls `UsageMeter.consume(userId, credits, limits)`.

The Upstash implementation (`packages/infrastructure/src/usage/redis-usage-meter.ts`)
runs the check-and-add atomically in a single Redis `EVAL` Lua script: it trims both
windows by score, sums the remaining credits, and only `ZADD`s the new charge when
neither window would exceed its limit. This closes the check-then-add race, so two
concurrent requests near the cap cannot both pass. When a window is full the use
case throws `QuotaExceededError`, which the API maps to HTTP `429`; the WhatsApp
assistant turns it into a friendly "limit reached" reply. Without Upstash the meter
is a no-op (everything allowed) in development and tests, the local-dev default. In
production a missing Upstash config instead returns a fail-closed meter that throws
on every call, so a misconfigured deploy surfaces loudly rather than silently
granting unlimited (and uncharged) AI.

## Plans and prices

| Plan | Entitlements added | 5-hour / weekly credits |
| ---- | ------------------ | ----------------------- |
| Free | `whatsappAssistant` | 5 / 15 |
| Pro | `calendarSync` | 40 / 200 |
| Premium | `premiumModel` | 80 / 500 |

Prices are not in the pure domain; gateway price refs live in env (per plan and
interval, monthly or annual).

## REST routes

Under `apps/web/src/app/api/v1/`, all `billing`-flag gated:

- `billing/checkout` (POST): body `{ plan, interval, market }`, session-auth,
  returns a `CheckoutSession` (`{ url }`). `market` must be `INTL`; `BR` answers
  `422 VALIDATION_ERROR` with an issue on `market` that names the route below.
- `billing/local-checkout` (POST): the Brazilian checkout, session-auth. Takes a
  CPF, plus card data and address when `method` is `card`; returns the Pix QR, the
  card confirmation or the trial end.
- `webhooks/stripe` (POST): verified by the `stripe-signature` header.
- `webhooks/asaas` (POST): verified by the `asaas-access-token` header.

## Env vars

Asaas: `ASAAS_BASE_URL`, `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`,
`ASAAS_VALUE_PRO_MONTHLY`, `ASAAS_VALUE_PRO_ANNUAL`, `ASAAS_VALUE_PREMIUM_MONTHLY`,
`ASAAS_VALUE_PREMIUM_ANNUAL`.

Stripe: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO_MONTHLY`,
`STRIPE_PRICE_PRO_ANNUAL`, `STRIPE_PRICE_PREMIUM_MONTHLY`,
`STRIPE_PRICE_PREMIUM_ANNUAL`.

Flag: `FEATURE_BILLING`.
