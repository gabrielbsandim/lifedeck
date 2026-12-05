import type { Clock } from '@/ports/clock'
import type { PendingActionStore } from '@/ports/pending-action-store'

export const CONFIRMATION_TTL_MS = 5 * 60_000

export type ConfirmationRequest = {
  done: false
  needsConfirmation: true
}

const CONFIRMATION_REQUEST: ConfirmationRequest = {
  done: false,
  needsConfirmation: true,
}

type ToolInput = Record<string, unknown>

// The same moment can be written with or without an offset; the key must not care.
function instant(value: unknown): unknown {
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN
  return Number.isNaN(time) ? value : new Date(time).toISOString()
}

// What each destructive tool acts on. Free text such as a cancel reason stays
// out, so rewording it between the question and the answer changes nothing.
// A tool that is not listed, or that answers null, runs without confirmation.
const TARGET_OF: Record<string, (input: ToolInput) => unknown[] | null> = {
  deleteTask: input => [input.taskId],
  deleteEvent: input => [input.eventId],
  cancelOccurrence: input => [input.seriesId, instant(input.occurrenceStart)],
  cancelBooking: input => [input.bookingId, input.scope ?? 'one'],
  rescheduleBooking: input => [input.bookingId, instant(input.startsAt)],
  undoActivity: input => (input.kind === 'created' ? [input.id] : null),
}

// Undoing a task logActivity created deletes that task, so a yes to one is a
// yes to the other: models ask with one tool and come back with the other.
const SAME_EFFECT: Record<string, string> = { undoActivity: 'deleteTask' }

export const CONFIRMED_TOOLS: readonly string[] = Object.keys(TARGET_OF)

export function confirmationKey(tool: string, input: unknown): string | null {
  const targetOf = Object.hasOwn(TARGET_OF, tool) ? TARGET_OF[tool] : undefined
  if (!targetOf || typeof input !== 'object' || input === null) {
    return null
  }
  const target = targetOf(input as ToolInput)
  return target === null
    ? null
    : JSON.stringify([SAME_EFFECT[tool] ?? tool, ...target])
}

export function isConfirmationRequest(
  value: unknown,
): value is ConfirmationRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as ConfirmationRequest).needsConfirmation === true
  )
}

export type AssistantTurn = { userId: string; turnId: string }

type Dependencies = {
  pendingActions: PendingActionStore
  clock: Clock
}

/**
 * The model cannot delete or cancel on its own say-so. The first call of a
 * destructive tool only records the request; it runs when the same request
 * comes back in a later turn, which only a new user message can start.
 */
export function makeConfirmationGate({ pendingActions, clock }: Dependencies) {
  return async function confirmed<T>(
    turn: AssistantTurn,
    tool: string,
    input: unknown,
    run: () => Promise<T>,
  ): Promise<T | ConfirmationRequest> {
    const key = confirmationKey(tool, input)
    if (key === null) {
      return run()
    }
    const now = clock.now()
    const pending = await pendingActions.find(turn.userId, key)
    const agreed =
      pending !== null &&
      pending.turnId !== turn.turnId &&
      pending.expiresAt.getTime() > now.getTime()
    if (agreed) {
      await pendingActions.delete(turn.userId, key)
      return run()
    }
    await pendingActions.save({
      userId: turn.userId,
      key,
      turnId: turn.turnId,
      expiresAt: new Date(now.getTime() + CONFIRMATION_TTL_MS),
    })
    return CONFIRMATION_REQUEST
  }
}

export type ConfirmationGate = ReturnType<typeof makeConfirmationGate>
