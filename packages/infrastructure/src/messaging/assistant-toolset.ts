import { tool } from 'ai'
import { z } from 'zod'
import type { AssistantTools } from '@lifedeck/application'

// The agent's tool map, wiring each AI SDK tool to the matching AssistantTools
// method for a given user. Kept as a pure builder so the wiring is unit-testable
// without a live model.
export function buildAssistantToolset(tools: AssistantTools, userId: string) {
  return {
    getToday: tool({
      description: "List the user's tasks for today with their ids and status.",
      inputSchema: z.object({}),
      execute: async () => tools.getToday(userId),
    }),
    getLists: tool({
      description: "List the user's lists with their ids.",
      inputSchema: z.object({}),
      execute: async () => tools.getLists(userId),
    }),
    getAgenda: tool({
      description:
        "List the user's calendar events with their ids. Defaults to the next 30 days; pass from/to (ISO 8601 with offset) to look at a specific period, e.g. a date weeks away.",
      inputSchema: z.object({
        from: z
          .string()
          .optional()
          .describe('Range start, ISO 8601 with offset. Omit for now.'),
        to: z
          .string()
          .optional()
          .describe('Range end, ISO 8601 with offset. Omit for 30 days out.'),
      }),
      execute: async ({ from, to }) => tools.getAgenda(userId, { from, to }),
    }),
    getWeather: tool({
      description:
        'Look up the weather for a place: the current conditions now plus a daily forecast up to about 16 days ahead. Use for questions about the weather somewhere ("weather in Lisbon this weekend", "current temperature in Rio", "will it rain next week"). Temperatures are Celsius.',
      inputSchema: z.object({
        location: z
          .string()
          .min(1)
          .max(160)
          .describe('Place name, e.g. "Lisbon" or "Rio de Janeiro".'),
        from: z
          .string()
          .optional()
          .describe(
            "First day of interest, YYYY-MM-DD in the place's local dates, resolved from the current date. Omit for the next several days.",
          ),
        to: z
          .string()
          .optional()
          .describe(
            'Last day of interest, YYYY-MM-DD. Omit to match `from`, or for the default window.',
          ),
      }),
      execute: async ({ location, from, to }) =>
        tools.getWeather({ location, from, to }),
    }),
    updateAssistantMemory: tool({
      description:
        "Save a durable fact about the user so later chats can personalize (home/work place, wake or quiet hours, working hours, a person they mention, the daily brief on/off and its hour). Pass only the fields to change; send null to clear one. Use addNote for a lasting preference that doesn't fit a field. Only call this for facts that stay true; never for one-off details or anything sensitive.",
      inputSchema: z.object({
        homeLocation: z
          .string()
          .max(160)
          .nullish()
          .describe('Home place name.'),
        workLocation: z
          .string()
          .max(160)
          .nullish()
          .describe('Work place name.'),
        wakeHour: z
          .number()
          .int()
          .min(0)
          .max(23)
          .nullish()
          .describe('Local hour (0-23) they usually wake.'),
        quietHoursStart: z.number().int().min(0).max(23).nullish(),
        quietHoursEnd: z.number().int().min(0).max(23).nullish(),
        workHoursStart: z
          .number()
          .int()
          .min(0)
          .max(23)
          .nullish()
          .describe('Local hour (0-23) the working day starts.'),
        workHoursEnd: z
          .number()
          .int()
          .min(0)
          .max(23)
          .nullish()
          .describe('Local hour (0-23) the working day ends.'),
        briefEnabled: z
          .boolean()
          .optional()
          .describe('Whether the daily brief is on.'),
        briefHour: z
          .number()
          .int()
          .min(0)
          .max(23)
          .nullish()
          .describe('Local hour (0-23) the daily brief should send.'),
        nudgesEnabled: z
          .boolean()
          .optional()
          .describe('Whether proactive nudges are on. Set false to stop them.'),
        people: z
          .array(
            z.object({
              name: z.string().min(1).max(80),
              relationship: z.string().max(60).nullish(),
            }),
          )
          .max(20)
          .optional()
          .describe('Replaces the saved people list.'),
        addNote: z
          .string()
          .min(1)
          .max(280)
          .optional()
          .describe('Append one lasting preference as a free-text note.'),
      }),
      execute: async input => tools.updateAssistantMemory(userId, input),
    }),
    addTask: tool({
      description:
        "Add a task. Defaults to today's list unless a listId is given. A task naming the same thing (even with the verb conjugated) already on the target list, or still pending from yesterday, is reused instead of duplicated: alreadyExisted with its stored title, and yesterday's is brought to today.",
      inputSchema: z.object({
        title: z.string().min(1).max(280).describe('The task title.'),
        listId: z
          .string()
          .uuid()
          .optional()
          .describe('Target list id from getLists. Omit for today.'),
        completed: z
          .boolean()
          .optional()
          .describe('true when the user has already done it.'),
      }),
      execute: async ({ title, listId, completed }) =>
        tools.addTask(userId, { title, listId, completed }),
    }),
    logActivity: tool({
      description:
        'Record something the user says they already did ("treinei ontem", "passeamos com a Rhaenyra", "went to the market"). Matches their habits and that day\'s tasks by name, even when the verb is conjugated, logs the habit or completes the task it finds, and only creates an already-completed task when nothing matches. Call once per activity; no lookup needed first.',
      inputSchema: z.object({
        title: z
          .string()
          .min(1)
          .max(280)
          .describe("The activity in the user's own words."),
        date: z
          .string()
          .optional()
          .describe('Civil date YYYY-MM-DD it happened. Omit for today.'),
        as: z
          .enum(['auto', 'habit', 'task'])
          .optional()
          .describe(
            'auto unless the user said which one they meant, e.g. correcting a habit log that should have been a task.',
          ),
        alsoKnownAs: z
          .array(z.string().max(120))
          .max(4)
          .optional()
          .describe(
            'The same activity named in the other languages the user may have saved it in (Portuguese, English, Spanish), as short noun or verb phrases: for "went to the gym", ["academia", "treinar", "gimnasio"]. Saved habits and tasks are matched by name, so a translation is what finds them.',
          ),
      }),
      // Some models fill every optional field, so a blank or padded date and an
      // "auto" kind must read as not given.
      execute: async ({ title, date, as, alsoKnownAs }) =>
        tools.logActivity(userId, {
          title,
          date: date?.match(/\d{4}-\d{2}-\d{2}/)?.[0],
          as: as === 'auto' ? undefined : as,
          alsoKnownAs: alsoKnownAs?.filter(name => name.trim() !== ''),
        }),
    }),
    undoActivity: tool({
      description:
        'Undo one logActivity result the user says was wrong: un-logs the habit, reopens the task, or deletes the task it created. Pass the entry from the action log exactly.',
      inputSchema: z.object({
        kind: z.enum(['habit', 'task', 'created']),
        id: z.string().uuid(),
        title: z.string().max(280),
        date: z.string().describe('Civil date YYYY-MM-DD from the log.'),
      }),
      execute: async input => tools.undoActivity(userId, input),
    }),
    completeTask: tool({
      description: 'Mark a task as completed by its id.',
      inputSchema: z.object({
        taskId: z.string().uuid().describe('Task id from getToday.'),
      }),
      execute: async ({ taskId }) => tools.completeTask(userId, taskId),
    }),
    reopenTask: tool({
      description: 'Reopen a completed task (set it back to pending).',
      inputSchema: z.object({
        taskId: z.string().uuid().describe('Task id from getToday.'),
      }),
      execute: async ({ taskId }) => tools.reopenTask(userId, taskId),
    }),
    renameTask: tool({
      description: 'Change the title of an existing task.',
      inputSchema: z.object({
        taskId: z.string().uuid().describe('Task id from getToday.'),
        title: z.string().min(1).max(280).describe('The new title.'),
      }),
      execute: async ({ taskId, title }) =>
        tools.renameTask(userId, taskId, title),
    }),
    deleteTask: tool({
      description: 'Delete a task by its id.',
      inputSchema: z.object({
        taskId: z.string().uuid().describe('Task id from getToday.'),
      }),
      execute: async ({ taskId }) => tools.deleteTask(userId, taskId),
    }),
    moveTaskToToday: tool({
      description: "Bring an earlier pending task into today's list.",
      inputSchema: z.object({
        taskId: z.string().uuid().describe('Task id from getToday.'),
      }),
      execute: async ({ taskId }) => tools.moveTaskToToday(userId, taskId),
    }),
    createList: tool({
      description: 'Create a new list.',
      inputSchema: z.object({
        title: z.string().min(1).max(120).describe('The list title.'),
      }),
      execute: async ({ title }) => tools.createList(userId, title),
    }),
    getHabits: tool({
      description:
        "List the user's habits with their ids, current streak, and whether each is done today and scheduled today. Use to answer streak questions and to find a habit's id before logging it.",
      inputSchema: z.object({}),
      execute: async () => tools.getHabits(userId),
    }),
    addHabit: tool({
      description:
        'Start tracking a habit. Cadence is daily, specific weekdays, or a number of times per week. Optionally set a local hour for a daily check-in.',
      inputSchema: z.object({
        title: z
          .string()
          .min(1)
          .max(120)
          .describe('The habit, e.g. "Meditate".'),
        cadence: z
          .discriminatedUnion('kind', [
            z.object({ kind: z.literal('daily') }),
            z.object({
              kind: z.literal('weekdays'),
              weekdays: z
                .array(z.number().int().min(0).max(6))
                .min(1)
                .describe('Weekdays, 0=Sunday .. 6=Saturday.'),
            }),
            z.object({
              kind: z.literal('times_per_week'),
              count: z.number().int().min(1).max(7),
            }),
          ])
          .describe('How often the habit is expected.'),
        checkinHour: z
          .number()
          .int()
          .min(0)
          .max(23)
          .nullish()
          .describe(
            'Local hour (0-23) for a proactive check-in. Omit for none.',
          ),
      }),
      execute: async ({ title, cadence, checkinHour }) =>
        tools.addHabit(userId, { title, cadence, checkinHour }),
    }),
    logHabit: tool({
      description:
        'Mark a habit done for a day (or un-mark it with done=false). Defaults to today. Get the habitId from getHabits first. Use when the user says they did a habit.',
      inputSchema: z.object({
        habitId: z.string().uuid().describe('Habit id from getHabits.'),
        date: z
          .string()
          .optional()
          .describe('Civil date YYYY-MM-DD. Omit for today.'),
        done: z
          .boolean()
          .optional()
          .describe('false to un-mark a day logged by mistake.'),
      }),
      execute: async ({ habitId, date, done }) =>
        tools.logHabit(userId, habitId, { date, done }),
    }),
    addSubtask: tool({
      description: 'Add a subtask to an existing task.',
      inputSchema: z.object({
        taskId: z.string().uuid().describe('Parent task id from getToday.'),
        title: z.string().min(1).max(280).describe('The subtask title.'),
      }),
      execute: async ({ taskId, title }) =>
        tools.addSubtask(userId, taskId, title),
    }),
    completeSubtask: tool({
      description: 'Mark a subtask as completed by its id.',
      inputSchema: z.object({
        subtaskId: z.string().uuid().describe('Subtask id.'),
      }),
      execute: async ({ subtaskId }) =>
        tools.completeSubtask(userId, subtaskId),
    }),
    addEvent: tool({
      description: 'Create a calendar event with ISO 8601 start and end times.',
      inputSchema: z.object({
        title: z.string().min(1).max(200).describe('The event title.'),
        startsAt: z.string().describe('Start time, ISO 8601.'),
        endsAt: z.string().describe('End time, ISO 8601.'),
        description: z.string().max(2000).optional(),
        location: z.string().max(300).optional(),
        allDay: z.boolean().optional(),
        reminders: z
          .array(z.number().int().min(0))
          .max(5)
          .optional()
          .describe('Minutes before start to remind, e.g. [10, 60].'),
      }),
      execute: async ({
        title,
        startsAt,
        endsAt,
        description,
        location,
        allDay,
        reminders,
      }) =>
        tools.addEvent(userId, {
          title,
          startsAt,
          endsAt,
          description,
          location,
          allDay,
          reminders,
        }),
    }),
    updateEvent: tool({
      description:
        'Update or reschedule a calendar event by its id. Only pass fields that change.',
      inputSchema: z.object({
        eventId: z.string().uuid().describe('Event id from getAgenda.'),
        title: z.string().min(1).max(200).optional(),
        startsAt: z.string().optional().describe('New start, ISO 8601.'),
        endsAt: z.string().optional().describe('New end, ISO 8601.'),
        description: z.string().max(2000).optional(),
        location: z.string().max(300).optional(),
        allDay: z.boolean().optional(),
        reminders: z.array(z.number().int().min(0)).max(5).optional(),
      }),
      execute: async ({ eventId, ...input }) =>
        tools.updateEvent(userId, eventId, input),
    }),
    rescheduleOccurrence: tool({
      description:
        'Reschedule or edit ONE occurrence of a recurring event (e.g. "this week\'s", "tomorrow\'s"), leaving the rest of the series unchanged. Only for events that getAgenda shows with a seriesId. Requires a synced calendar.',
      inputSchema: z.object({
        seriesId: z
          .string()
          .uuid()
          .describe("The occurrence's seriesId from getAgenda."),
        occurrenceStart: z
          .string()
          .describe(
            "The occurrence's occurrenceStart from getAgenda, echoed back unchanged.",
          ),
        title: z.string().min(1).max(200).describe('The event title.'),
        startsAt: z.string().describe('New start, ISO 8601 with offset.'),
        endsAt: z.string().describe('New end, ISO 8601 with offset.'),
      }),
      execute: async ({ seriesId, occurrenceStart, title, startsAt, endsAt }) =>
        tools.rescheduleOccurrence(userId, {
          seriesId,
          occurrenceStart,
          title,
          startsAt,
          endsAt,
        }),
    }),
    cancelOccurrence: tool({
      description:
        'Cancel (delete) ONE occurrence of a recurring event (e.g. "today\'s", "this week\'s"), leaving the rest of the series. Only for events that getAgenda shows with a seriesId. Requires a synced calendar.',
      inputSchema: z.object({
        seriesId: z
          .string()
          .uuid()
          .describe("The occurrence's seriesId from getAgenda."),
        occurrenceStart: z
          .string()
          .describe(
            "The occurrence's occurrenceStart from getAgenda, echoed back unchanged.",
          ),
      }),
      execute: async ({ seriesId, occurrenceStart }) =>
        tools.cancelOccurrence(userId, { seriesId, occurrenceStart }),
    }),
    deleteEvent: tool({
      description: 'Delete a calendar event by its id.',
      inputSchema: z.object({
        eventId: z.string().uuid().describe('Event id from getAgenda.'),
      }),
      execute: async ({ eventId }) => tools.deleteEvent(userId, eventId),
    }),
    findTime: tool({
      description:
        "Find free time slots of a given length within the user's working hours, avoiding their existing events (Premium). Returns proposed slots as local ISO times; confirm one with the user, then book it with addEvent.",
      inputSchema: z.object({
        durationMin: z
          .number()
          .int()
          .min(5)
          .max(1440)
          .describe('Desired slot length in minutes, e.g. 60.'),
        from: z
          .string()
          .optional()
          .describe('Earliest start to consider, ISO 8601. Defaults to now.'),
        to: z
          .string()
          .optional()
          .describe(
            'Latest end to consider, ISO 8601. Defaults to a week out.',
          ),
      }),
      execute: async ({ durationMin, from, to }) =>
        tools.findTime(userId, { durationMin, from, to }),
    }),
    findClient: tool({
      description:
        "Find the user's booking clients by name (accents ignored, any part of the name), email or phone. Always call this before booking for, moving or cancelling a client's booking. Several matches means ask the user which one.",
      inputSchema: z.object({
        query: z
          .string()
          .min(1)
          .max(120)
          .describe('Name, email or phone as the user said it.'),
      }),
      execute: async ({ query }) => tools.findClient(userId, query),
    }),
    addClient: tool({
      description:
        'Add a new booking client. Needs an email or a phone number. Only after findClient found nobody. When a client with that name already exists nothing is created (added=false with matches): ask the user, then retry with confirmedNew=true only if it is really someone else.',
      inputSchema: z.object({
        name: z.string().min(1).max(120),
        email: z.string().max(254).optional(),
        phone: z
          .string()
          .max(32)
          .optional()
          .describe('Phone with country code, e.g. +5511987654321.'),
        confirmedNew: z
          .boolean()
          .optional()
          .describe(
            'true only when the user confirmed this is a different person from the matches.',
          ),
      }),
      execute: async input => tools.addClient(userId, input),
    }),
    listBookingSlots: tool({
      description:
        "Free slots of one of the user's booking services, as local ISO times. Omit serviceId when the user has one service; with several, the answer lists them with serviceId=null and you ask which one. Defaults to the next 7 days.",
      inputSchema: z.object({
        serviceId: z.string().uuid().optional(),
        from: z
          .string()
          .optional()
          .describe('Earliest start, ISO 8601 with offset. Defaults to now.'),
        to: z
          .string()
          .optional()
          .describe('Latest start, ISO 8601 with offset. Defaults to 7 days.'),
      }),
      execute: async input => tools.listBookingSlots(userId, input),
    }),
    bookForClient: tool({
      description:
        'Book a service for a client the user picked a time for. Takes the client id from findClient or addClient, never a name. booked=false with existing means the client already has that service that week: reschedule that booking instead unless the user wants an extra session.',
      inputSchema: z.object({
        clientId: z.string().uuid().describe('Client id from findClient.'),
        serviceId: z
          .string()
          .uuid()
          .describe('Service id from listBookingSlots.'),
        startsAt: z.string().describe('Start, ISO 8601 with offset.'),
        note: z.string().max(1000).optional(),
        alsoKeepExisting: z
          .boolean()
          .optional()
          .describe(
            'true only when the user wants this in addition to the existing booking.',
          ),
      }),
      execute: async input => tools.bookForClient(userId, input),
    }),
    listMyBookings: tool({
      description:
        "The user's upcoming client bookings (pending and confirmed) with ids, from yesterday to 30 days out by default. Pass clientId to narrow to one client, includeClosed for cancelled or past outcomes.",
      inputSchema: z.object({
        from: z.string().optional().describe('ISO 8601 with offset.'),
        to: z.string().optional().describe('ISO 8601 with offset.'),
        clientId: z.string().uuid().optional(),
        includeClosed: z.boolean().optional(),
      }),
      execute: async input => tools.listMyBookings(userId, input),
    }),
    bookSeriesForClient: tool({
      description:
        'Book a weekly series of a service for a client (for example every Monday and Friday at 10:00). Without confirmed it only returns the planned dates and which are taken; call again with confirmed=true after the user agrees. Taken dates are skipped.',
      inputSchema: z.object({
        clientId: z.string().uuid().describe('Client id from findClient.'),
        serviceId: z
          .string()
          .uuid()
          .describe('Service id from listBookingSlots.'),
        startsAt: z
          .string()
          .describe('First session start, ISO 8601 with offset.'),
        weekdays: z
          .array(z.number().int().min(0).max(6))
          .min(1)
          .describe('Weekdays to repeat on, 0 Sunday to 6 Saturday.'),
        count: z
          .number()
          .int()
          .min(2)
          .max(52)
          .optional()
          .describe('Total number of sessions.'),
        until: z
          .string()
          .optional()
          .describe('Last possible date, YYYY-MM-DD.'),
        note: z.string().max(1000).optional(),
        confirmed: z
          .boolean()
          .optional()
          .describe('true only after the user agreed to the listed dates.'),
      }),
      execute: async input => tools.bookSeriesForClient(userId, input),
    }),
    cancelBooking: tool({
      description:
        'Cancel a client booking by id (from listMyBookings). scope=series also cancels the later sessions of its series. The client is emailed.',
      inputSchema: z.object({
        bookingId: z.string().uuid(),
        reason: z.string().max(1000).optional(),
        scope: z.enum(['one', 'series']).optional(),
      }),
      execute: async input => tools.cancelBooking(userId, input),
    }),
    rescheduleBooking: tool({
      description:
        'Move an existing client booking to a new start time, keeping the same booking. Use this for every change of time; never book a second one. The client is emailed.',
      inputSchema: z.object({
        bookingId: z
          .string()
          .uuid()
          .describe('Booking id from listMyBookings.'),
        startsAt: z.string().describe('New start, ISO 8601 with offset.'),
      }),
      execute: async input => tools.rescheduleBooking(userId, input),
    }),
    shareBookingLink: tool({
      description:
        "The public link to the user's booking page and one link per service, to send to a client.",
      inputSchema: z.object({}),
      execute: async () => tools.shareBookingLink(userId),
    }),
  }
}
