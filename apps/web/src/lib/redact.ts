import type { ErrorEvent } from '@sentry/nextjs'

const REDACTED = '[redacted]'
const MAX_DEPTH = 6

const SENSITIVE_KEY =
  /pass(word)?|secret|token|authorization|cookie|api[-_]?key|signature|credential/i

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

export function redact(value: unknown, depth = 0): unknown {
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
    return { name: value.name, message: redactText(value.message) }
  }
  if (Array.isArray(value)) {
    return value.map(item => redact(item, depth + 1))
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      redactEntry(key, entry, depth),
    ]),
  )
}

function redactEntry(key: string, entry: unknown, depth: number): unknown {
  if (typeof entry === 'string' && SENSITIVE_KEY.test(key)) {
    return REDACTED
  }
  return redact(entry, depth + 1)
}

type SentryRequest = NonNullable<ErrorEvent['request']>

function scrubRequest(request: SentryRequest): SentryRequest {
  const withoutCookies = Object.entries(request).filter(
    ([key]) => key !== 'cookies',
  )
  return redact(Object.fromEntries(withoutCookies)) as SentryRequest
}

// Sentry's beforeSend. The user id stays, since it is how an event is tied to
// an account; everything else that can carry personal data goes through redact.
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = { ...event }
  if (event.message) {
    scrubbed.message = redactText(event.message)
  }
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
  if (event.exception?.values) {
    scrubbed.exception = {
      ...event.exception,
      values: event.exception.values.map(value => ({
        ...value,
        ...(value.value ? { value: redactText(value.value) } : {}),
      })),
    }
  }
  return scrubbed
}
