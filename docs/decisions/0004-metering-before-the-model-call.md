# 0004. Credits are debited before the model call

## Context

Every assistant turn costs money at a provider. Metering after the call is
the natural order, but a crash, a timeout or a concurrent second message
between the call and the debit gives away a paid turn, and a user at zero
credits can still start one.

## Decision

A turn takes a per-user lock, then debits the credit, then calls the model.
Any failure after the debit refunds it. A deployment that cannot serve the
modality (no transcriber, no vision reader) refuses the turn before the debit.

## Consequences

- The failure mode is the cheap one: at worst a refund is lost and a user is
  owed one credit, instead of the product paying for turns nobody was charged
  for.
- The lock makes "one turn at a time per user" explicit, which also keeps the
  conversation history ordered across the app and WhatsApp.
- The turn deadline (45 s) sits under the lock's lifetime (60 s), so a slow
  provider cannot hold a user's lock past its expiry.
- A refund is a second write that can itself fail, and it is not retried.
- Price is per modality and model tier, decided before the call, so a turn
  that turns out to need many tool rounds costs the user the same as a short
  one. The step and token caps bound what that can cost us.
