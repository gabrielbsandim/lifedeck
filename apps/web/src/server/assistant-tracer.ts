import { after } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import type { AgentSpan, AgentTracer } from '@lifedeck/application'
import {
  createOtlpAgentTracer,
  parseOtlpHeaders,
} from '@lifedeck/infrastructure'
import { log } from '@/server/api/logger'
import { appConfig } from '@/server/config'

const OPERATION = {
  step: 'gen_ai.chat',
  tool: 'gen_ai.execute_tool',
  turn: 'gen_ai.invoke_agent',
} as const

// Writes each span as a structured log line and, when the request is sampled,
// as a Sentry span under the request's trace.
export const assistantTracer: AgentTracer = {
  span(span: AgentSpan): void {
    log('info', 'assistant_span', {
      ...span,
      startedAt: span.startedAt.toISOString(),
    })
    Sentry.startInactiveSpan({
      name: span.name,
      op: OPERATION[span.kind],
      startTime: span.startedAt,
      attributes: {
        'lifedeck.turn_id': span.turnId,
        'lifedeck.prompt_version': span.promptVersion,
        'gen_ai.request.model': span.model,
        'gen_ai.usage.input_tokens': span.inputTokens,
        'gen_ai.usage.output_tokens': span.outputTokens,
        'gen_ai.response.finish_reasons': span.finishReason,
        'lifedeck.tool_ok': span.kind === 'tool' ? span.ok : undefined,
        'lifedeck.turn_ok': span.kind === 'turn' ? span.ok : undefined,
      },
    }).end(span.startedAt.getTime() + span.latencyMs)
  },
}

// A turn outside a request (a script, an eval) has no response to outlive, and
// after() refuses to run there.
function keepAlive(task: Promise<void>): void {
  try {
    after(task)
  } catch {
    void task
  }
}

// Every span, not the sampled tenth, also goes to the OpenTelemetry collector
// when one is configured.
export function buildAssistantTracer(): AgentTracer {
  const { otel, release } = appConfig()
  if (!otel.endpoint) {
    return assistantTracer
  }
  const exported = createOtlpAgentTracer(
    {
      endpoint: otel.endpoint,
      headers: parseOtlpHeaders(otel.headers),
      serviceName: otel.serviceName,
      serviceVersion: release,
    },
    {
      defer: keepAlive,
      onError: error =>
        log('warn', 'assistant span export failed', { error: String(error) }),
    },
  )
  return {
    span(span: AgentSpan): void {
      assistantTracer.span(span)
      exported.span(span)
    },
  }
}
