import * as Sentry from '@sentry/nextjs'
import type { AgentSpan, AgentTracer } from '@lifedeck/application'
import { log } from '@/server/api/logger'

const OPERATION = { step: 'gen_ai.chat', tool: 'gen_ai.execute_tool' } as const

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
        'lifedeck.tool_ok': span.ok,
      },
    }).end(span.startedAt.getTime() + span.latencyMs)
  },
}
