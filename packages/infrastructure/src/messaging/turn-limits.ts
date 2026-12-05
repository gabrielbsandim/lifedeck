import { mapStrings } from '@/messaging/untrusted-text'

// Under the 60 s turn lock and webhook budget, leaving room to store the reply.
export const TURN_DEADLINE_MS = 45_000
export const MEDIA_DEADLINE_MS = 30_000
// A runaway bound, not a style limit: reasoning tokens count against it too.
export const MAX_OUTPUT_TOKENS = 8192
export const MAX_MODEL_RETRIES = 1
export const MAX_INBOUND_TEXT_CHARS = 4000

const MAX_TOOL_STRING_CHARS = 2000
const MAX_TOOL_RESULT_CHARS = 60_000

const TOO_LARGE = {
  tooLarge: true,
  message:
    'The result was too large to read. Ask again for a narrower range or a single item.',
}

function clip(text: string): string {
  return text.length > MAX_TOOL_STRING_CHARS
    ? `${text.slice(0, MAX_TOOL_STRING_CHARS)}…`
    : text
}

/**
 * Keeps one tool result from flooding the context: a synced event description
 * can be any length, and whatever a tool returns is paid for on every step.
 */
export function capToolResult<T>(value: T): T | typeof TOO_LARGE {
  const clipped = mapStrings(value, clip) as T
  const size = (JSON.stringify(clipped) ?? '').length
  return size > MAX_TOOL_RESULT_CHARS ? TOO_LARGE : clipped
}

export function clipInboundText(text: string): string {
  return text.slice(0, MAX_INBOUND_TEXT_CHARS)
}
