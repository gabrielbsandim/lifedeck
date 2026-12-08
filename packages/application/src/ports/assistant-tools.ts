import type { WeatherLookup, WeatherQuery } from '@/ports/weather-provider'

export type AssistantTaskSummary = {
  id: string
  title: string
  status: string
}

export type AssistantEventSummary = {
  id: string
  title: string
  startsAt: string
  endsAt: string
  // For a single occurrence of a recurring series: the series' real id and this
  // occurrence's original start (an opaque UTC token to echo back). Both null on
  // a plain, non-recurring event. Reschedule one occurrence with these;
  // edit the whole series with updateEvent on the seriesId.
  seriesId: string | null
  occurrenceStart: string | null
}

export type AssistantOccurrenceReschedule = {
  seriesId: string
  occurrenceStart: string
  title: string
  startsAt: string
  endsAt: string
}

export type AssistantListSummary = {
  id: string
  title: string
}

// How often a habit is expected. Mirrors the domain HabitCadence so the agent
// can create a habit with any of the three shapes.
export type AssistantHabitCadence =
  | { kind: 'daily' }
  | { kind: 'weekdays'; weekdays: number[] }
  | { kind: 'times_per_week'; count: number }

export type AssistantHabitSummary = {
  id: string
  title: string
  currentStreak: number
  doneToday: boolean
  scheduledToday: boolean
  active: boolean
}

// The outcome of reporting something the user already did. `kind` tells the
// assistant what it actually touched, so it can confirm in the user's terms
// ("logged your workout", "checked that off") instead of guessing:
// - `habit`: an existing habit was logged for that day (`currentStreak` follows)
// - `task`: a task already on that day's board was completed
// - `created`: nothing matched, so a task was created already completed
export type AssistantActivityLog = {
  kind: 'habit' | 'task' | 'created'
  id: string
  /** The stored title that was matched, so the assistant echoes the real name. */
  title: string
  /** Civil date the activity was recorded on, YYYY-MM-DD. */
  date: string
  currentStreak?: number
}

// Restricts logActivity to one meaning when the user has already said which one
// they meant, so a correction cannot land on the habit a second time.
export type AssistantActivityTarget = 'habit' | 'task'

// Grounds the assistant in the user's local time so it resolves "tomorrow" and
// sets clock times in the right zone. Without it the model has no anchor and
// guesses the date and drifts times by the UTC offset.
export type AssistantContext = {
  timezone: string
  /** Current instant as ISO 8601 in the user's zone, e.g. 2026-07-18T00:36:00-03:00. */
  nowIso: string
  /** Weekday of the current instant in the user's zone, e.g. Saturday. */
  weekday: string
  /**
   * A compact, one-fact-per-line summary of the durable assistant memory (home,
   * work, routine, people, notes), or an empty string when nothing is saved.
   * The user's own words: the prompt must frame it as untrusted data.
   */
  memory: string
}

// A structured update to the durable assistant memory. Absent keys are left
// unchanged; a nullable field sent as null clears it; `people` replaces the
// whole list; `addNote` appends one note.
export type AssistantMemoryUpdate = {
  homeLocation?: string | null
  workLocation?: string | null
  wakeHour?: number | null
  quietHoursStart?: number | null
  quietHoursEnd?: number | null
  workHoursStart?: number | null
  workHoursEnd?: number | null
  briefEnabled?: boolean
  briefHour?: number | null
  nudgesEnabled?: boolean
  people?: { name: string; relationship?: string | null }[]
  addNote?: string
}

// A "find me time" request. `durationMin` is required; the window defaults to
// the next week and the work hours to the user's profile when omitted.
export type AssistantFindTimeInput = {
  durationMin: number
  from?: string
  to?: string
}

// A proposed free slot, in the user's local ISO time so the model reads back a
// wall-clock the user recognizes.
export type AssistantFreeSlot = {
  startsAt: string
  endsAt: string
}

export type AssistantEventInput = {
  title: string
  startsAt: string
  endsAt: string
  description?: string | null
  location?: string | null
  allDay?: boolean
  reminders?: number[]
}

export type AssistantEventUpdate = {
  title?: string
  startsAt?: string
  endsAt?: string
  description?: string | null
  location?: string | null
  allDay?: boolean
  reminders?: number[]
}

export type AssistantBookingClient = {
  id: string
  name: string
  email: string | null
  phone: string | null
}

export type AssistantBookingService = {
  id: string
  name: string | null
  durationMin: number
}

// Times are local ISO in the user's zone, like the agenda.
export type AssistantBookingSummary = {
  id: string
  title: string
  serviceId: string
  serviceName: string | null
  clientId: string
  clientName: string | null
  startsAt: string
  endsAt: string
  status: string
  // Set when the booking is one session of a weekly series.
  seriesId: string | null
}

export type AssistantClientInput = {
  name: string
  email?: string | null
  phone?: string | null
  confirmedNew?: boolean
}

// `added: false` with matches means nothing was created: a client with that
// name already exists and the user has to say which one, or confirm a new one.
export type AssistantClientResult = {
  added: boolean
  id: string | null
  name: string
  matches: AssistantBookingClient[]
}

export type AssistantBookForClientInput = {
  clientId: string
  serviceId: string
  startsAt: string
  note?: string | null
  alsoKeepExisting?: boolean
}

// `booked: false` means the client already holds a booking of that service
// close by, which is almost always a reschedule the model mistook for a booking.
export type AssistantBookForClientResult =
  | ({ booked: true; existing: [] } & AssistantBookingSummary)
  | { booked: false; existing: AssistantBookingSummary[] }

export type AssistantBookSeriesInput = {
  clientId: string
  serviceId: string
  // The first session; later ones repeat its time on the given weekdays.
  startsAt: string
  // 0 is Sunday.
  weekdays: number[]
  count?: number | null
  until?: string | null
  note?: string | null
  // False returns the plan only, so the user sees the dates before booking.
  confirmed?: boolean
}

export type AssistantSeriesSession = { startsAt: string; open: boolean }

export type AssistantBookSeriesResult =
  | { booked: false; sessions: AssistantSeriesSession[] }
  | {
      booked: true
      seriesId: string
      sessions: AssistantBookingSummary[]
      skipped: string[]
    }

export type AssistantBookingSlots = {
  services: AssistantBookingService[]
  // Null when the user has several services and must pick one first.
  serviceId: string | null
  slots: AssistantFreeSlot[]
}

export type AssistantBookingsQuery = {
  from?: string
  to?: string
  clientId?: string
  includeClosed?: boolean
}

// Booking (Pro and Premium): the user's clients book their services. Every
// mutation takes ids from a read, so a name never becomes a second client.
export interface BookingAssistantTools {
  findClient(
    userId: string,
    query: string,
  ): Promise<{ clients: AssistantBookingClient[] }>
  addClient(
    userId: string,
    input: AssistantClientInput,
  ): Promise<AssistantClientResult>
  listBookingSlots(
    userId: string,
    input: { serviceId?: string; from?: string; to?: string },
  ): Promise<AssistantBookingSlots>
  bookForClient(
    userId: string,
    input: AssistantBookForClientInput,
  ): Promise<AssistantBookForClientResult>
  listMyBookings(
    userId: string,
    query: AssistantBookingsQuery,
  ): Promise<{ bookings: AssistantBookingSummary[] }>
  bookSeriesForClient(
    userId: string,
    input: AssistantBookSeriesInput,
  ): Promise<AssistantBookSeriesResult>
  cancelBooking(
    userId: string,
    input: {
      bookingId: string
      reason?: string | null
      // `series` also cancels the later sessions of its weekly series.
      scope?: 'one' | 'series' | null
    },
  ): Promise<{ ok: boolean }>
  rescheduleBooking(
    userId: string,
    input: { bookingId: string; startsAt: string },
  ): Promise<{ ok: true } & AssistantBookingSummary>
  shareBookingLink(userId: string): Promise<{
    url: string
    active: boolean
    services: { name: string | null; url: string }[]
  }>
}

// The surface the WhatsApp assistant can act on. Every mutation references an
// entity by id, so the reads (getToday/getAgenda/getLists) return ids the model
// can thread into the mutations. Implementations delegate to the same use cases
// the REST API uses, so tenant/ownership checks are enforced identically.
export interface AssistantTools extends BookingAssistantTools {
  // Reads
  getContext(userId: string): Promise<AssistantContext>
  getToday(userId: string): Promise<{ tasks: AssistantTaskSummary[] }>
  getLists(userId: string): Promise<{ lists: AssistantListSummary[] }>
  getAgenda(
    userId: string,
    range?: { from?: string; to?: string },
  ): Promise<{ events: AssistantEventSummary[] }>
  // Read-only weather lookup for any place, up to the provider's ~16-day
  // horizon. Not scoped to the user: the place and dates come from the query.
  getWeather(query: WeatherQuery): Promise<WeatherLookup>
  // Save a durable fact the user shared (home, work, routine, family member, a
  // lasting preference) so later turns can personalize. Returns the refreshed
  // memory summary so the assistant can confirm what it now knows.
  updateAssistantMemory(
    userId: string,
    update: AssistantMemoryUpdate,
  ): Promise<{ ok: boolean; memory: string }>

  // Tasks
  // Adds a task, unless one naming the same thing is already on the target list
  // or waiting to carry over, in which case that one is returned (`alreadyExisted`)
  // with its stored title. The assistant used to duplicate a task it had just
  // been told about, because the only way to notice was to read the board first.
  addTask(
    userId: string,
    input: { title: string; listId?: string; completed?: boolean },
  ): Promise<{
    id: string
    title: string
    added: boolean
    alreadyExisted: boolean
  }>
  // "I already did X": records it against whatever the user actually tracks, a
  // habit or a task, creating a completed task only when nothing matches. One
  // call so the assistant cannot land halfway (a task added but left pending, or
  // a confirmation with nothing recorded at all).
  logActivity(
    userId: string,
    input: {
      title: string
      date?: string
      as?: AssistantActivityTarget
      // The same activity in other words or languages, tried when the title
      // itself matches nothing ("went to the gym" against the habit "Academia").
      alsoKnownAs?: readonly string[]
    },
  ): Promise<AssistantActivityLog>
  // Reverts one logActivity result, so "no, that was the walk" undoes the habit
  // log instead of leaving it and adding a second record next to it.
  undoActivity(
    userId: string,
    input: AssistantActivityLog,
  ): Promise<{ ok: boolean }>
  completeTask(userId: string, taskId: string): Promise<{ ok: boolean }>
  reopenTask(userId: string, taskId: string): Promise<{ ok: boolean }>
  renameTask(
    userId: string,
    taskId: string,
    title: string,
  ): Promise<{ ok: boolean }>
  deleteTask(userId: string, taskId: string): Promise<{ ok: boolean }>
  moveTaskToToday(userId: string, taskId: string): Promise<{ ok: boolean }>

  // Habits
  getHabits(userId: string): Promise<{ habits: AssistantHabitSummary[] }>
  addHabit(
    userId: string,
    input: {
      title: string
      cadence: AssistantHabitCadence
      checkinHour?: number | null
    },
  ): Promise<{ id: string; added: boolean }>
  logHabit(
    userId: string,
    habitId: string,
    input?: { date?: string; done?: boolean },
  ): Promise<{ ok: boolean; currentStreak: number; doneToday: boolean }>

  // Lists
  createList(userId: string, title: string): Promise<{ id: string }>

  // Subtasks
  addSubtask(
    userId: string,
    taskId: string,
    title: string,
  ): Promise<{ id: string }>
  completeSubtask(userId: string, subtaskId: string): Promise<{ ok: boolean }>

  // Calendar
  addEvent(
    userId: string,
    input: AssistantEventInput,
  ): Promise<{ id: string; added: boolean }>
  updateEvent(
    userId: string,
    eventId: string,
    input: AssistantEventUpdate,
  ): Promise<{ ok: boolean }>
  rescheduleOccurrence(
    userId: string,
    input: AssistantOccurrenceReschedule,
  ): Promise<{ ok: boolean }>
  cancelOccurrence(
    userId: string,
    input: { seriesId: string; occurrenceStart: string },
  ): Promise<{ ok: boolean }>
  deleteEvent(userId: string, eventId: string): Promise<{ ok: boolean }>
  // Smart scheduling (Premium): propose free slots of the requested length in
  // the user's working hours, clear of existing events. The assistant then books
  // a chosen slot with addEvent.
  findTime(
    userId: string,
    input: AssistantFindTimeInput,
  ): Promise<{ slots: AssistantFreeSlot[] }>
}
