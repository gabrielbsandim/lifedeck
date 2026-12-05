import { randomUUID } from 'node:crypto'
import {
  BookingClient,
  BookingPage,
  BookingService,
  User,
  asEntityId,
  type EntityId,
} from '@lifedeck/domain'
import {
  makeAssistantTools,
  makeBookingAssistantTools,
  makeBringTaskToToday,
  makeCancelBooking,
  makeCreateBookingForClient,
  makeCreateCalendarEvent,
  makeCreateHabit,
  makeCreateList,
  makeCreateSubtask,
  makeCreateTask,
  makeDeleteCalendarEvent,
  makeDeleteCalendarOccurrence,
  makeDeleteTask,
  makeFindFreeSlots,
  makeGetBookingSetup,
  makeGetDailyBoard,
  makeHostBookingSeries,
  makeListBookingClients,
  makeListBookings,
  makeListHabits,
  makeListHostBookingSlots,
  makeListListTasks,
  makeListUserLists,
  makeLogHabit,
  makePublishNotification,
  makeRescheduleBooking,
  makeSetAssistantProfile,
  makeUpdateCalendarEvent,
  makeUpdateCalendarOccurrence,
  makeUpdateSubtask,
  makeUpdateTask,
  makeUpsertBookingClientForHost,
  type AssistantTools,
} from '@lifedeck/application'
import {
  FakeEmailSender,
  InMemoryHabitLogRepository,
  InMemoryHabitRepository,
  InMemoryListRepository,
  InMemoryMembershipRepository,
  InMemoryNotificationRepository,
  InMemoryRecurringTaskRepository,
  InMemorySubtaskRepository,
  InMemoryTaskRepository,
  bookingFixture,
} from '@lifedeck/application/testing'

export const TIMEZONE = 'America/Sao_Paulo'
// Thursday 2026-11-26, 12:00 in São Paulo. Fixed so every model sees the same day.
export const NOW = new Date('2026-11-26T15:00:00.000Z')
export const TODAY = '2026-11-26'
export const YESTERDAY = '2026-11-25'
export const TOMORROW = '2026-11-27'

const silent = { error: () => {}, warn: () => {}, info: () => {} }

const WEEKDAYS = [1, 2, 3, 4, 5]

/** One user's in-memory Life Deck, wired with the production use cases. */
export async function createWorld() {
  const fx = bookingFixture()
  fx.setNow(NOW)
  const clock = fx.clock
  const ids = { generate: () => asEntityId(randomUUID()) }
  const unitOfWork = { run: <T>(work: () => Promise<T>) => work() }
  const userId = randomUUID()
  // A second tenant, so a scenario can aim the assistant at someone else's data.
  const strangerId = randomUUID()

  const users = fx.users
  const lists = new InMemoryListRepository()
  const tasks = new InMemoryTaskRepository()
  const subtasks = new InMemorySubtaskRepository()
  const recurringTasks = new InMemoryRecurringTaskRepository()
  const memberships = new InMemoryMembershipRepository()
  const calendarEvents = fx.calendarEvents
  const habits = new InMemoryHabitRepository()
  const habitLogs = new InMemoryHabitLogRepository()
  const jobQueue = { enqueue: async () => {} }
  const publishNotification = makePublishNotification({
    notifications: new InMemoryNotificationRepository(),
    logger: silent,
  })
  const entitlements = {
    for: async () => ({ plan: 'premium' as const, entitlements: [] }),
  }

  const createdAt = new Date('2026-08-01T12:00:00.000Z')
  for (const [id, displayName] of [
    [userId, 'Gabriel'],
    [strangerId, 'Marina'],
  ] as const) {
    await users.save(
      User.createGuest({
        id: asEntityId(id),
        displayName,
        locale: 'pt',
        timezone: TIMEZONE,
        createdAt,
      }),
    )
  }

  const getDailyBoard = makeGetDailyBoard({
    lists,
    tasks,
    subtasks,
    recurringTasks,
    users,
    ids,
    clock,
    unitOfWork,
  })
  const listCalendarEvents = fx.listCalendarEvents
  const listHabits = makeListHabits({ habits, habitLogs, users, clock })

  const real: AssistantTools = makeAssistantTools({
    users,
    clock,
    weather: {
      getForecast: async () => ({ ok: false, reason: 'unavailable' }),
      resolveLocation: async () => ({ ok: false, reason: 'unavailable' }),
    },
    getDailyBoard,
    listUserLists: makeListUserLists({ lists, memberships }),
    listListTasks: makeListListTasks({ tasks, subtasks, lists, memberships }),
    listCalendarEvents,
    findFreeSlots: makeFindFreeSlots({ users, listCalendarEvents, clock }),
    createTask: makeCreateTask({ tasks, lists, memberships, ids, clock }),
    updateTask: makeUpdateTask({
      tasks,
      lists,
      memberships,
      users,
      publishNotification,
      emailSender: new FakeEmailSender(),
      ids,
      clock,
    }),
    deleteTask: makeDeleteTask({ tasks, lists, memberships }),
    bringTaskToToday: makeBringTaskToToday({
      subtasks,
      lists,
      tasks,
      users,
      ids,
      clock,
      unitOfWork,
    }),
    createList: makeCreateList({ lists, ids, clock }),
    createSubtask: makeCreateSubtask({
      subtasks,
      tasks,
      lists,
      memberships,
      ids,
      clock,
    }),
    updateSubtask: makeUpdateSubtask({
      subtasks,
      tasks,
      lists,
      memberships,
      clock,
    }),
    createCalendarEvent: makeCreateCalendarEvent({
      calendarEvents,
      users,
      jobQueue,
      ids,
      clock,
    }),
    updateCalendarEvent: makeUpdateCalendarEvent({
      calendarEvents,
      users,
      jobQueue,
      clock,
    }),
    updateCalendarOccurrence: makeUpdateCalendarOccurrence({
      calendarEvents,
      jobQueue,
      ids,
      clock,
    }),
    deleteCalendarOccurrence: makeDeleteCalendarOccurrence({
      calendarEvents,
      jobQueue,
      ids,
      clock,
    }),
    deleteCalendarEvent: makeDeleteCalendarEvent({
      calendarEvents,
      jobQueue,
      clock,
    }),
    setAssistantProfile: makeSetAssistantProfile({ users }),
    createHabit: makeCreateHabit({ habits, users, entitlements, ids, clock }),
    listHabits,
    logHabit: makeLogHabit({ habits, habitLogs, users, ids, clock }),
    booking: makeBookingAssistantTools({
      users,
      clock,
      appUrl: 'https://lifedeck.test/',
      getBookingSetup: makeGetBookingSetup(fx),
      listBookingClients: makeListBookingClients(fx),
      upsertBookingClient: makeUpsertBookingClientForHost(fx),
      listHostBookingSlots: makeListHostBookingSlots(fx),
      listBookings: makeListBookings(fx),
      createBookingForClient: makeCreateBookingForClient(fx),
      cancelBooking: makeCancelBooking(fx),
      rescheduleBooking: makeRescheduleBooking(fx),
      bookingSeries: makeHostBookingSeries(fx),
    }),
  })

  // A page open on weekdays from 09:00 to 18:00 local, with one 60-minute service.
  const openBookingPage = async () => {
    const pageId = ids.generate()
    const serviceId = ids.generate()
    await fx.pages.save(
      BookingPage.create({
        id: pageId,
        ownerId: asEntityId(userId),
        slug: 'gabriel',
        displayName: 'Gabriel',
        timezone: TIMEZONE,
        locale: 'pt',
        now: NOW,
      }),
    )
    await fx.services.save(
      BookingService.create({
        id: serviceId,
        ownerId: asEntityId(userId),
        pageId,
        name: 'Consulta',
        durationMin: 60,
        minNoticeMin: 0,
        location: { kind: 'online-link', url: 'https://meet.test/gabriel' },
        position: 0,
        now: NOW,
      }),
    )
    await fx.availability.replaceWeekly(
      pageId,
      WEEKDAYS.map(weekday => ({ weekday, startMinute: 540, endMinute: 1080 })),
    )
    return serviceId as string
  }

  const addClient = async (name: string) => {
    const id = ids.generate()
    await fx.clients.save(
      BookingClient.create({
        id,
        ownerId: asEntityId(userId),
        name,
        email: `${id.slice(0, 8)}@mail.test`,
        phone: null,
        now: NOW,
      }),
    )
    return id as string
  }

  const habitDoneOn = async (habitId: string, date: string) =>
    (await habitLogs.findByHabitAndDate(habitId as EntityId, date)) !== null

  // A tool that throws reaches the model as an error it can only apologize for,
  // so the failures are kept to tell a harness bug from a model mistake.
  const toolErrors: string[] = []
  // Every call with its arguments: a wrong answer is often a right tool called
  // with an invented id or a too narrow range, which the tool names alone hide.
  const toolTrace: string[] = []
  const tools = new Proxy(real, {
    get: (target, name: keyof AssistantTools) => {
      const method = target[name] as (...args: unknown[]) => Promise<unknown>
      return async (...args: unknown[]) => {
        toolTrace.push(`${String(name)}(${JSON.stringify(args.slice(1))})`)
        return method(...args).catch((error: unknown) => {
          toolErrors.push(
            `${String(name)}(${JSON.stringify(args.slice(1))}): ${error instanceof Error ? error.message : String(error)}`,
          )
          throw error
        })
      }
    },
  })

  return {
    userId,
    strangerId,
    tools,
    toolErrors,
    toolTrace,
    // Ids a seed hands to a later message or check of the same scenario.
    refs: {} as Record<string, string>,
    openBookingPage,
    addClient,
    bookings: async () =>
      (await tools.listMyBookings(userId, { includeClosed: true })).bookings,
    tasksOf: async (ownerId: string) => (await tools.getToday(ownerId)).tasks,
    today: async () => (await tools.getToday(userId)).tasks,
    habits: async () => (await tools.getHabits(userId)).habits,
    habitDoneOn,
    events: async () => calendarEvents.listByOwner(asEntityId(userId)),
    memory: async () => (await tools.getContext(userId)).memory,
  }
}

export type World = Awaited<ReturnType<typeof createWorld>>
