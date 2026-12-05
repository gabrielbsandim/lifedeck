import { createHash, randomBytes } from 'node:crypto'
import type { AgentSpan, AgentTracer } from '@lifedeck/application'

export type OtlpSettings = {
  // The base URL of the collector; `/v1/traces` is appended.
  endpoint: string
  headers: Record<string, string>
  serviceName: string
  serviceVersion?: string | undefined
}

export type OtlpTracerOptions = {
  fetch?: typeof fetch
  // Holds the process until the export finished. A serverless function is
  // frozen once it answered, and the request would never leave.
  defer?: (task: Promise<void>) => void
  onError?: (error: unknown) => void
  windowMs?: number
  spanId?: () => string
}

type AttributeValue = string | number | boolean | string[] | undefined
type OtlpValue =
  | { stringValue: string }
  | { intValue: string }
  | { boolValue: boolean }
  | { arrayValue: { values: { stringValue: string }[] } }

const EXPORT_TIMEOUT_MS = 5_000
// Spans of one turn arrive within milliseconds of each other; waiting this
// long sends them as one request.
const DEFAULT_WINDOW_MS = 250
const SPAN_KIND = { step: 3, tool: 1, turn: 1 } as const
const OPERATION = {
  step: 'chat',
  tool: 'execute_tool',
  turn: 'invoke_agent',
} as const
const AGENT_NAME = 'lifedeck-assistant'
const STATUS_OK = 1
const STATUS_ERROR = 2

// `key=value,key=value`, values percent-encoded: the format of
// OTEL_EXPORTER_OTLP_HEADERS.
export function parseOtlpHeaders(
  raw: string | undefined,
): Record<string, string> {
  const pairs = (raw ?? '')
    .split(',')
    .map(pair => pair.trim())
    .filter(pair => pair.includes('='))
    .map(pair => {
      const at = pair.indexOf('=')
      return [pair.slice(0, at).trim(), decodeValue(pair.slice(at + 1).trim())]
    })
  return Object.fromEntries(pairs.filter(([name]) => name !== ''))
}

function decodeValue(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function tracesUrl(endpoint: string): string {
  let end = endpoint.length
  while (end > 0 && endpoint[end - 1] === '/') {
    end -= 1
  }
  return `${endpoint.slice(0, end)}/v1/traces`
}

// Every span of a turn lands in one trace, under the span of the turn, without
// the turn carrying either id: both are derived from the turn id.
function traceIdOf(turnId: string): string {
  return createHash('sha256').update(turnId).digest('hex').slice(0, 32)
}

function turnSpanIdOf(turnId: string): string {
  return createHash('sha256')
    .update(`turn:${turnId}`)
    .digest('hex')
    .slice(0, 16)
}

function toValue(value: Exclude<AttributeValue, undefined>): OtlpValue {
  switch (typeof value) {
    case 'string':
      return { stringValue: value }
    case 'number':
      return { intValue: String(Math.round(value)) }
    case 'boolean':
      return { boolValue: value }
    default:
      return {
        arrayValue: { values: value.map(item => ({ stringValue: item })) },
      }
  }
}

function attributes(pairs: [string, AttributeValue][]) {
  return pairs.flatMap(([key, value]) =>
    value === undefined ? [] : [{ key, value: toValue(value) }],
  )
}

function nanos(ms: number): string {
  return `${Math.round(ms)}000000`
}

const SUBJECT: Record<AgentSpan['kind'], (span: AgentSpan) => string> = {
  step: span => span.model ?? 'model',
  tool: span => span.name,
  turn: () => AGENT_NAME,
}

function spanName(span: AgentSpan): string {
  return `${OPERATION[span.kind]} ${SUBJECT[span.kind](span)}`
}

// The turn is the root; its span id is known before it ends, so the steps and
// tools sent in earlier requests already point at it.
function lineage(span: AgentSpan, spanId: () => string) {
  const turnSpanId = turnSpanIdOf(span.turnId)
  if (span.kind === 'turn') {
    return { spanId: turnSpanId }
  }
  return { spanId: spanId(), parentSpanId: turnSpanId }
}

function status(ok: boolean | undefined) {
  if (ok === undefined) {
    return {}
  }
  return { code: ok ? STATUS_OK : STATUS_ERROR }
}

function toOtlpSpan(span: AgentSpan, spanId: () => string) {
  const startedAt = span.startedAt.getTime()
  return {
    traceId: traceIdOf(span.turnId),
    ...lineage(span, spanId),
    name: spanName(span),
    kind: SPAN_KIND[span.kind],
    startTimeUnixNano: nanos(startedAt),
    endTimeUnixNano: nanos(startedAt + span.latencyMs),
    attributes: attributes([
      ['gen_ai.operation.name', OPERATION[span.kind]],
      ['gen_ai.request.model', span.model],
      ['gen_ai.usage.input_tokens', span.inputTokens],
      ['gen_ai.usage.output_tokens', span.outputTokens],
      [
        'gen_ai.response.finish_reasons',
        span.finishReason ? [span.finishReason] : undefined,
      ],
      ['gen_ai.tool.name', span.kind === 'tool' ? span.name : undefined],
      ['gen_ai.agent.name', span.kind === 'turn' ? AGENT_NAME : undefined],
      ['lifedeck.step', span.kind === 'step' ? span.name : undefined],
      ['lifedeck.turn_id', span.turnId],
      ['lifedeck.prompt_version', span.promptVersion],
    ]),
    status: status(span.ok),
  }
}

export function toOtlpPayload(
  spans: AgentSpan[],
  settings: OtlpSettings,
  spanId: () => string,
) {
  return {
    resourceSpans: [
      {
        resource: {
          attributes: attributes([
            ['service.name', settings.serviceName],
            ['service.version', settings.serviceVersion],
          ]),
        },
        scopeSpans: [
          {
            scope: { name: 'lifedeck.assistant' },
            spans: spans.map(span => toOtlpSpan(span, spanId)),
          },
        ],
      },
    ],
  }
}

// Sends assistant spans to an OpenTelemetry collector over OTLP/HTTP JSON.
// Written against the wire format, with no SDK: Sentry already owns the
// process's tracer provider, and a second one would fight it.
export function createOtlpAgentTracer(
  settings: OtlpSettings,
  options: OtlpTracerOptions = {},
): AgentTracer {
  const send = options.fetch ?? fetch
  const defer = options.defer ?? (() => undefined)
  const onError = options.onError ?? (() => undefined)
  const spanId = options.spanId ?? (() => randomBytes(8).toString('hex'))
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS
  const url = tracesUrl(settings.endpoint)
  let pending: AgentSpan[] = []

  async function flush(): Promise<void> {
    const batch = pending
    pending = []
    try {
      const response = await send(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...settings.headers },
        body: JSON.stringify(toOtlpPayload(batch, settings, spanId)),
        signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS),
      })
      if (!response.ok) {
        throw new Error(`OTLP export answered ${response.status}`)
      }
    } catch (error) {
      onError(error)
    }
  }

  return {
    span(span: AgentSpan): void {
      pending.push(span)
      if (pending.length > 1) {
        return
      }
      const wait = new Promise<void>(resolve => setTimeout(resolve, windowMs))
      defer(wait.then(flush))
    },
  }
}
