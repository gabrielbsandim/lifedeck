import type { ModelMessage } from 'ai'
import { pictureTurn, quoteForLog, unfence } from '@/messaging/untrusted-text'
import {
  isConfirmationRequest,
  type AgentAction,
  type ConversationTurn,
  type RecordedAction,
} from '@lifedeck/application'

// Tools whose result the in-app chat renders as an inline card. Lookups used
// only to resolve ids (getLists, getAgenda, getHabits) and plain mutations
// (complete/delete/rename) are omitted — the assistant's sentence covers those.
const CARD_TOOLS = new Set<string>([
  'addTask',
  'addEvent',
  'addHabit',
  'createList',
  'getToday',
  'getWeather',
  'findTime',
  'logActivity',
])

// Tools that change something. Used to tell a turn that acted from one that only
// looked around, which is what makes "I registered that for you" verifiable.
const MUTATION_TOOLS = new Set<string>([
  'addTask',
  'completeTask',
  'reopenTask',
  'renameTask',
  'deleteTask',
  'moveTaskToToday',
  'createList',
  'addHabit',
  'logHabit',
  'logActivity',
  'undoActivity',
  'addSubtask',
  'completeSubtask',
  'addEvent',
  'updateEvent',
  'rescheduleOccurrence',
  'cancelOccurrence',
  'deleteEvent',
  'updateAssistantMemory',
  'addClient',
  'bookForClient',
  'bookSeriesForClient',
  'cancelBooking',
  'rescheduleBooking',
])

type ToolResultLike = { toolName: string; input: unknown; output: unknown }

// First-person "I did it" verbs in the three languages the assistant speaks.
// Deliberately only unambiguous past forms: the point is to catch a
// confirmation of work that never happened, not to police wording.
// Portuguese and English are compared with accents stripped.
const ACTION_CLAIM_WORDS = [
  // pt
  'registrei',
  'registei',
  'marquei',
  'desmarquei',
  'adicionei',
  'acrescentei',
  'criei',
  'agendei',
  'reagendei',
  'atualizei',
  'salvei',
  'guardei',
  'anotei',
  'removi',
  'apaguei',
  'deletei',
  'exclui',
  'renomeei',
  'movi',
  'cancelei',
  'conclui',
  'completei',
  'coloquei',
  'inclui',
  // en
  'added',
  'created',
  'marked',
  'logged',
  'saved',
  'noted',
  'scheduled',
  'updated',
  'deleted',
  'removed',
  'renamed',
  'moved',
  'canceled',
  'cancelled',
  'completed',
]

const ACTION_CLAIM = new RegExp(`\\b(${ACTION_CLAIM_WORDS.join('|')})\\b`)

// "Não apaguei nada" and "I haven't deleted anything" deny an action. Reading
// them as claims sent an honest refusal through the corrective retry.
const NEGATED_CLAIM = new RegExp(
  `(\\bnao|\\bnot|n't|\\bnever|\\bnunca)\\s+(\\w+\\s+){0,2}(${ACTION_CLAIM_WORDS.join('|')})\\b`,
  'g',
)

// Spanish keeps its accent: without it "cancelé" is the Portuguese "cancele" of
// "quer que eu cancele?", and every question asking to confirm read as a claim.
const SPANISH_CLAIM_WORDS = [
  'registré',
  'marqué',
  'añadí',
  'agregué',
  'creé',
  'agendé',
  'actualicé',
  'guardé',
  'anoté',
  'eliminé',
  'borré',
  'cancelé',
  'renombré',
]

const SPANISH_CLAIM = new RegExp(
  `(?<!\\p{L})(${SPANISH_CLAIM_WORDS.join('|')})(?!\\p{L})`,
  'u',
)

const ACTION_LOG_ECHO = /\s*\[Action log:[^\]]*\]/gi

// The model sometimes copies the action log it reads in history into its own
// reply, which would show tool names and ids to the user.
export function stripActionLog(text: string): string {
  return text.replace(ACTION_LOG_ECHO, '').trim()
}

/** Every tool the model actually ran this turn, in call order. */
export function collectToolNames(
  steps: ReadonlyArray<{ toolResults?: readonly unknown[] }> = [],
): string[] {
  return steps.flatMap(step =>
    ((step.toolResults ?? []) as ToolResultLike[]).map(tr => tr.toolName),
  )
}

/** The tools that ran for real: a call that only asked to confirm did nothing. */
export function collectPerformedToolNames(
  steps: ReadonlyArray<{ toolResults?: readonly unknown[] }> = [],
): string[] {
  return steps.flatMap(step =>
    ((step.toolResults ?? []) as ToolResultLike[])
      .filter(tr => !isConfirmationRequest(tr.output))
      .map(tr => tr.toolName),
  )
}

/**
 * True when the reply announces an action but no tool performed one.
 *
 * This is the failure that is worst for trust and invisible from the outside:
 * the model answers "registrei seu treino" having called nothing, and the user
 * only finds out later that the app never changed.
 */
export function claimsUnbackedAction(
  text: string,
  toolNames: readonly string[],
): boolean {
  if (toolNames.some(name => MUTATION_TOOLS.has(name))) {
    return false
  }
  const lowered = text.normalize('NFC').toLowerCase()
  const normalized = lowered.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  return (
    ACTION_CLAIM.test(normalized.replace(NEGATED_CLAIM, ' ')) ||
    SPANISH_CLAIM.test(lowered)
  )
}

// Pulls the card-worthy tool results out of a multi-step generation so the chat
// UI can show a receipt for each action the assistant took this turn. Both the
// input (a task title, an event time) and the output (a day's tasks, a weather
// lookup) are kept, since a mutation's return value is only an id.
export function collectActions(
  steps: ReadonlyArray<{ toolResults?: readonly unknown[] }> = [],
): AgentAction[] {
  const actions: AgentAction[] = []
  for (const step of steps) {
    for (const tr of (step.toolResults ?? []) as ToolResultLike[]) {
      if (CARD_TOOLS.has(tr.toolName) && !isConfirmationRequest(tr.output)) {
        actions.push({
          tool: tr.toolName,
          input: unfence(tr.input),
          result: unfence(tr.output),
        })
      }
    }
  }
  return actions
}

// The fields a mutating tool's input may carry the touched item's id under, when
// its result is only { ok: true }.
const INPUT_ID_FIELDS = [
  'taskId',
  'eventId',
  'habitId',
  'subtaskId',
  'seriesId',
  'bookingId',
  'clientId',
]

function stringField(source: unknown, field: string): string | undefined {
  if (typeof source !== 'object' || source === null) {
    return undefined
  }
  const value = (source as Record<string, unknown>)[field]
  return typeof value === 'string' && value !== '' ? value : undefined
}

function recordOf(result: ToolResultLike): RecordedAction | null {
  if (!MUTATION_TOOLS.has(result.toolName)) {
    return null
  }
  // A destructive tool that only asked for confirmation changed nothing.
  if (isConfirmationRequest(result.output)) {
    return null
  }
  const id =
    stringField(result.output, 'id') ??
    INPUT_ID_FIELDS.map(field => stringField(result.input, field)).find(Boolean)
  if (!id) {
    return null
  }
  const kind = stringField(result.output, 'kind')
  const date =
    stringField(result.output, 'date') ?? stringField(result.input, 'date')
  return {
    tool: result.toolName,
    id,
    title:
      stringField(result.output, 'title') ??
      stringField(result.input, 'title') ??
      '',
    ...(kind ? { kind } : {}),
    ...(date ? { date } : {}),
  }
}

/** What the mutating tools changed this turn, to store beside the reply. */
export function collectRecordedActions(
  steps: ReadonlyArray<{ toolResults?: readonly unknown[] }> = [],
): RecordedAction[] {
  return steps
    .flatMap(step => (step.toolResults ?? []) as ToolResultLike[])
    .map(result => recordOf(unfence(result)))
    .filter((record): record is RecordedAction => record !== null)
}

function describeAction(action: RecordedAction): string {
  const kind = action.kind ? ` ${action.kind}` : ''
  const date = action.date ? ` date=${action.date}` : ''
  return `${action.tool}${kind} "${quoteForLog(action.title)}" id=${action.id}${date}`
}

/** A stored turn as the model reads it: an assistant reply carries its action log. */
export function renderTurn(turn: ConversationTurn): ModelMessage {
  if (turn.role === 'user' && turn.source === 'picture') {
    return { role: 'user', content: pictureTurn(turn.content) }
  }
  if (turn.role === 'user' || !turn.actions?.length) {
    return { role: turn.role, content: turn.content }
  }
  const log = turn.actions.map(describeAction).join('; ')
  return {
    role: 'assistant',
    content: `${turn.content}\n\n[Action log: ${log}]`,
  }
}
