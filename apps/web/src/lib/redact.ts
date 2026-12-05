import type { BrowserOptions, ErrorEvent } from '@sentry/nextjs'

type TransactionEvent = Parameters<
  NonNullable<BrowserOptions['beforeSendTransaction']>
>[0]

const REDACTED = '[redacted]'
const MAX_DEPTH = 6

const SENSITIVE_KEY =
  /pass(word)?|secret|token|authorization|cookie|api[-_]?key|signature|credential/i

// Keys whose value is something a person typed, where a name or an address has
// no shape a pattern can catch. Log lines only: a Sentry event has `title` and
// `description` keys of its own.
const FREE_TEXT_KEY =
  /^(text|title|notes?|description|transcript|prompt|reply|address)$/i

// Order matters: a token or a signed URL can contain something that looks like
// an email or a phone, so the wider shapes are replaced first.
const PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]'],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, '$1 [token]'],
  [
    /([?&](?:token|code|key|secret|signature|password)=)[^&\s"']+/gi,
    `$1${REDACTED}`,
  ],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]'],
  [/\+\d[\d\s().-]{8,16}\d/g, '[phone]'],
  [/\(\d{2}\)\s?\d{4,5}-?\d{4}/g, '[phone]'],
  // A bare run of digits the length of a phone. The lookarounds keep ids and
  // UUID segments, which sit next to letters or dashes, untouched.
  [/(?<![\w-])\d{10,13}(?![\w-])/g, '[phone]'],
]

export function redactText(text: string): string {
  return PATTERNS.reduce(
    (current, [pattern, replacement]) => current.replace(pattern, replacement),
    text,
  )
}

// An error from a provider or the database quotes the value it choked on, and
// that value can be a name or an address. A quoted identifier (a column, a
// constraint, a code) is kept, since it is what makes the error readable.
const ERROR_KEY = /^(error|cause|detail|reason)$/i
const IDENTIFIER = /^[a-z_][a-z0-9_.:/-]*$/
const QUOTED = /(?<!\w)(["'`])([^"'`\n]{1,200})\1(?!\w)/g
const KEY_VALUE = /=\(([^()\n]{1,200})\)/g

function quotedValue(content: string): string {
  return IDENTIFIER.test(content)
    ? content
    : `[quoted, ${content.length} chars]`
}

export function redactErrorText(text: string): string {
  return redactText(text)
    .replace(
      QUOTED,
      (_, quote: string, content: string) =>
        `${quote}${quotedValue(content)}${quote}`,
    )
    .replace(KEY_VALUE, (_, content: string) => `=(${quotedValue(content)})`)
}

export function redact(value: unknown, depth = 0, freeText = false): unknown {
  if (typeof value === 'string') {
    return redactText(value)
  }
  if (value === null || typeof value !== 'object' || value instanceof Date) {
    return value
  }
  if (depth >= MAX_DEPTH) {
    return '[truncated]'
  }
  if (value instanceof Error) {
    return { name: value.name, message: redactErrorText(value.message) }
  }
  if (Array.isArray(value)) {
    return value.map(item => redact(item, depth + 1, freeText))
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      redactEntry(key, entry, depth, freeText),
    ]),
  )
}

function redactEntry(
  key: string,
  entry: unknown,
  depth: number,
  freeText: boolean,
): unknown {
  if (typeof entry !== 'string') {
    return redact(entry, depth + 1, freeText)
  }
  if (SENSITIVE_KEY.test(key)) {
    return REDACTED
  }
  if (freeText && FREE_TEXT_KEY.test(key)) {
    return `[text, ${entry.length} chars]`
  }
  if (ERROR_KEY.test(key)) {
    return redactErrorText(entry)
  }
  return redactText(entry)
}

/** For a log line: what `redact` does, and typed text replaced by its length. */
export function redactLog(value: unknown): unknown {
  return redact(value, 0, true)
}

type SentryRequest = NonNullable<ErrorEvent['request']>

function scrubRequest(request: SentryRequest): SentryRequest {
  const withoutCookies = Object.entries(request).filter(
    ([key]) => key !== 'cookies',
  )
  return redact(Object.fromEntries(withoutCookies)) as SentryRequest
}

type Shared = Pick<
  ErrorEvent,
  'user' | 'request' | 'extra' | 'contexts' | 'breadcrumbs'
>

// The user id stays, since it is how an event is tied to an account; everything
// else that can carry personal data goes through redact.
function scrubShared(event: Shared): Shared {
  const scrubbed: Shared = {}
  if (event.user) {
    scrubbed.user = event.user.id === undefined ? {} : { id: event.user.id }
  }
  if (event.request) {
    scrubbed.request = scrubRequest(event.request)
  }
  if (event.extra) {
    scrubbed.extra = redact(event.extra) as NonNullable<ErrorEvent['extra']>
  }
  if (event.contexts) {
    scrubbed.contexts = redact(event.contexts) as NonNullable<
      ErrorEvent['contexts']
    >
  }
  if (event.breadcrumbs) {
    scrubbed.breadcrumbs = redact(event.breadcrumbs) as NonNullable<
      ErrorEvent['breadcrumbs']
    >
  }
  return scrubbed
}

// Sentry's beforeSend.
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = { ...event, ...scrubShared(event) }
  if (event.message) {
    scrubbed.message = redactText(event.message)
  }
  if (event.exception?.values) {
    scrubbed.exception = {
      ...event.exception,
      values: event.exception.values.map(value => ({
        ...value,
        ...(value.value ? { value: redactErrorText(value.value) } : {}),
      })),
    }
  }
  return scrubbed
}

// Sentry's beforeSendTransaction. A span describes a query or an outbound call,
// so its description and data can carry the same things an error can.
export function scrubTransaction(event: TransactionEvent): TransactionEvent {
  const scrubbed: TransactionEvent = { ...event, ...scrubShared(event) }
  if (event.transaction) {
    scrubbed.transaction = redactText(event.transaction)
  }
  if (event.spans) {
    scrubbed.spans = event.spans.map(span => ({
      ...span,
      ...(span.description
        ? { description: redactText(span.description) }
        : {}),
      data: redact(span.data) as typeof span.data,
    }))
  }
  return scrubbed
}
