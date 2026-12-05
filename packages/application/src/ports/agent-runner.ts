import type { Entitlement } from '@lifedeck/domain'
import type {
  ConversationTurn,
  RecordedAction,
} from '@/ports/conversation-store'
import type { MediaPayload } from '@/ports/messaging-channel'

export type AgentModelTier = 'flash' | 'pro'

// One step of a turn in progress: a tool the assistant just started.
export type AgentProgress = { tool: string }

export type AgentRunInput = {
  userId: string
  // The user's text. Optional when `audio` is provided instead: a voice note
  // the assistant understands directly (multimodally), so it disambiguates with
  // full task/calendar context rather than acting on a lossy transcription.
  message?: string
  audio?: MediaPayload
  // What a vision model read off a picture the user sent, in place of
  // `message`. Kept apart because a third party may have written that text.
  picture?: string
  history: ConversationTurn[]
  model?: AgentModelTier
  // The plan entitlements granted to this user, so the runner can gate
  // entitlement-scoped tools (e.g. smart scheduling). Omitted means none extra.
  entitlements?: Entitlement[]
  // Told as each tool starts, so a channel that can show a turn in progress
  // has something to show before the reply exists.
  onProgress?: (step: AgentProgress) => void
}

// A card-worthy action the assistant took this turn: a tool it ran that the
// client renders as an inline "receipt" card (task added, event scheduled, list
// created, the day's overview, weather, a free slot). The client maps it by
// `tool` name, reading display data from `input` (the arguments the model
// passed, e.g. a task title or event time — mutation results only carry an id)
// and richer payloads from `result` (the tool's return value, e.g. the day's
// tasks or a weather lookup). Non-card tools (lookups, deletes) are omitted. The
// WhatsApp channel ignores this; only the in-app chat renders it.
export type AgentAction = {
  tool: string
  input: unknown
  result: unknown
}

export type AgentReply = {
  text: string
  actions?: AgentAction[]
  // Every tool the model ran this turn, in call order. Logged by the caller: a
  // turn that confirms work it never did is otherwise indistinguishable, in the
  // logs, from one that worked.
  toolCalls?: string[]
  // What the mutating tools changed, stored with the reply in history so the
  // next turn can correct "the task I just created" by id.
  recorded?: RecordedAction[]
  // The reply still claims an action no tool performed, even after the runner's
  // corrective retry. Always a defect worth surfacing.
  unverifiedClaim?: boolean
  // Which revision of the instructions produced the reply, logged with the turn.
  promptVersion?: string
  // The first provider failed and the second one answered. Logged with the turn.
  fallback?: boolean
}

export interface AgentRunner {
  run(input: AgentRunInput): Promise<AgentReply>
}
