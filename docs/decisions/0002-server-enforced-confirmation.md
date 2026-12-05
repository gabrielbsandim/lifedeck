# 0002. The server, not the prompt, confirms destructive actions

## Context

The model reads text other people wrote (calendar events, booking notes,
pictures). A prompt that says "ask before deleting" is a request: injected
text, or the model itself on a bad day, can skip it.

## Decision

Six tools that destroy or move something do nothing on their first call. The
server stores a pending action keyed by user, tool and target and answers
`needsConfirmation`. The action runs only when the same call arrives in a
later turn, within five minutes. A turn starts only with a new user message.

## Consequences

- The guarantee does not depend on the model: nothing is deleted in the turn
  that proposed it, however many steps the model takes.
- It costs the user one extra message for every destructive action, including
  the ones they clearly meant.
- It does not prove consent. The model still reads the second message. The
  claim is narrower than "the user confirmed" and is documented as such.
- The store fails closed. If Redis is down, destructive tools fail and the
  rest of the assistant keeps working.
- Rejected: a confirmation token the model must echo back (the model can be
  talked into echoing it) and a UI-only confirm button (WhatsApp has none).
