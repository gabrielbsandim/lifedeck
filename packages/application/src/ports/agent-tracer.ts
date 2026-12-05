// One unit of work inside an assistant turn: a model step, or a tool the model
// ran. It describes how the turn went and never what was said, so it holds no
// prompt, no reply and no tool argument.
export type AgentSpan = {
  kind: 'step' | 'tool'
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
