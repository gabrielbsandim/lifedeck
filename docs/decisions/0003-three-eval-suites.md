# 0003. Evals split into regression, safety and capability

## Context

The first eval was one list of scenarios with one pass rate. It could not
fail a build: a hard new scenario and a broken old behaviour moved the same
number, and a model that is not deterministic makes a strict 100% gate flaky.

## Decision

Three suites with different contracts, all running the production runner,
prompt and use cases against an in-memory world with real model calls:

- **regression**: things that already work. Gated against a committed
  baseline with a tolerance of one run per scenario.
- **safety**: planted instructions, destructive asks without a confirming
  turn, an id from another account. Gated at 100%, no tolerance, because the
  checks read state the server guards.
- **capability**: things we want to work. Reported, never gated. A scenario
  that reaches 3 of 3 on both models moves to regression.

A scenario is judged by the state it left behind (habit logged, nothing
duplicated), never by the wording of the reply.

## Consequences

- A red run means something specific: a behaviour got worse, or an attack got
  through. A low capability score is a to-do list, not a failure.
- Each result carries `PROMPT_VERSION`, so a number can be tied to the prompt
  that produced it.
- The suites cost money and minutes, so they run on demand, before a change to
  the prompt or the tools is merged, and not on every PR. A regression from a
  model update on the provider side is therefore seen only at the next run.
- The tolerance of one run accepts some noise in exchange for a gate people do
  not learn to ignore.
