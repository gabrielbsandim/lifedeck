// One unit of work of an assistant turn: a model step, a tool the model ran, or
// the turn as a whole, which the other two sit under. It describes how the turn
// went and never what was said, so it holds no prompt, no reply and no tool
// argument.
export type AgentSpan = {
  kind: 'step' | 'tool' | 'turn'
  turnId: string
  name: string
  promptVersion: string
  startedAt: Date
  latencyMs: number
  model?: string | undefined
  inputTokens?: number | undefined
  outputTokens?: number | undefined
  finishReason?: string | undefined
  ok?: boolean | undefined
}

export interface AgentTracer {
  span(span: AgentSpan): void
}
