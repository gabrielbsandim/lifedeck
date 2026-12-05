import { vi } from 'vitest'
import type { AssistantContext, AssistantTools } from '@lifedeck/application'

export const USER_ID = 'user-1'

export const CONTEXT: AssistantContext = {
  timezone: 'America/Sao_Paulo',
  nowIso: '2026-07-20T09:00:00-03:00',
  weekday: 'Monday',
  memory: '',
}

// A spy AssistantTools: every method records its call and returns a sentinel so
// a tool's execute can be asserted to delegate the right arguments through.
export function spyTools(
  overrides: Partial<AssistantTools> = {},
): AssistantTools {
  const method = (value: unknown) => vi.fn().mockResolvedValue(value)
  return {
    getContext: method(CONTEXT),
    getToday: method({ tasks: [] }),
    getLists: method({ lists: [] }),
    getAgenda: method({ events: [] }),
    getWeather: method({ current: null, daily: [] }),
    updateAssistantMemory: method({ ok: true, memory: 'Home: Lisbon' }),
    addTask: method({ id: 'task-1', added: true, alreadyExisted: false }),
    logActivity: method({
      kind: 'habit',
      id: 'habit-1',
      title: 'Treinar',
      date: '2026-07-19',
      currentStreak: 3,
    }),
    undoActivity: method({ ok: true }),
    completeTask: method({ ok: true }),
    reopenTask: method({ ok: true }),
    renameTask: method({ ok: true }),
    deleteTask: method({ ok: true }),
    moveTaskToToday: method({ ok: true }),
    createList: method({ id: 'list-1' }),
    getHabits: method({ habits: [] }),
    addHabit: method({ id: 'habit-1', added: true }),
    logHabit: method({ ok: true, currentStreak: 5, doneToday: true }),
    addSubtask: method({ id: 'sub-1' }),
    completeSubtask: method({ ok: true }),
    addEvent: method({ id: 'event-1' }),
    updateEvent: method({ ok: true }),
    rescheduleOccurrence: method({ ok: true }),
    cancelOccurrence: method({ ok: true }),
    deleteEvent: method({ ok: true }),
    findTime: method({ slots: [] }),
    findClient: method({ clients: [] }),
    addClient: method({
      added: true,
      id: 'client-1',
      name: 'Bia',
      matches: [],
    }),
    listBookingSlots: method({ services: [], serviceId: null, slots: [] }),
    bookForClient: method({ booked: true, id: 'booking-1', existing: [] }),
    listMyBookings: method({ bookings: [] }),
    cancelBooking: method({ ok: true }),
    rescheduleBooking: method({ ok: true, id: 'booking-1' }),
    shareBookingLink: method({ url: 'https://x.test/b/ana', services: [] }),
    ...overrides,
  } as AssistantTools
}

// Runs a tool's execute the way the AI SDK would, ignoring the options arg.
export function runTool(tool: { execute?: unknown }, args: unknown) {
  return (tool.execute as (a: unknown, o: unknown) => Promise<unknown>)(
    args,
    {},
  )
}
