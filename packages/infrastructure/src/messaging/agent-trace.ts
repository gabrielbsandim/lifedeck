import type { AgentSpan, AgentTracer } from '@lifedeck/application'
import { PROMPT_VERSION } from '@/messaging/assistant-prompt'
import { wrapTools } from '@/messaging/untrusted-text'

type FinishedStep = {
  usage?: {
    inputTokens?: number | undefined
    outputTokens?: number | undefined
  }
  finishReason?: string
  response?: { modelId?: string }
}

export const NO_TRACER: AgentTracer = { span: () => {} }

// Emits one span per model step, one per tool call and one for the turn they
// belong to. A step's latency runs from the end of the previous step, so it
// includes the tools the model called in it; each tool also gets its own span.
export function startTurnTrace(
  tracer: AgentTracer,
  turnId: string,
  now: () => number = Date.now,
) {
  const turnStartedAt = now()
  let stepStartedAt = turnStartedAt
  let stepIndex = 0

  // Tracing observes the turn. A tracer that throws must not break it.
  const emit = (span: Omit<AgentSpan, 'turnId' | 'promptVersion'>) => {
    try {
      tracer.span({ ...span, turnId, promptVersion: PROMPT_VERSION })
    } catch {
      return
    }
  }

  return {
    step(step: FinishedStep): void {
      const endedAt = now()
      emit({
        kind: 'step',
        name: `step ${stepIndex}`,
        startedAt: new Date(stepStartedAt),
        latencyMs: endedAt - stepStartedAt,
        model: step.response?.modelId,
        inputTokens: step.usage?.inputTokens,
        outputTokens: step.usage?.outputTokens,
        finishReason: step.finishReason,
      })
      stepIndex += 1
      stepStartedAt = endedAt
    },

    tools<T extends Record<string, unknown>>(tools: T): T {
      return wrapTools(tools, async (name, input, run, options) => {
        const startedAt = now()
        let ok = false
        try {
          const result = await run(input, options)
          ok = true
          return result
        } finally {
          emit({
            kind: 'tool',
            name,
            startedAt: new Date(startedAt),
            latencyMs: now() - startedAt,
            ok,
          })
        }
      })
    },

    end(ok: boolean): void {
      emit({
        kind: 'turn',
        name: 'turn',
        startedAt: new Date(turnStartedAt),
        latencyMs: now() - turnStartedAt,
        ok,
      })
    },
  }
}

export type TurnTrace = ReturnType<typeof startTurnTrace>
