import {
  CALENDAR_DELETE_JOB,
  CALENDAR_PULL_JOB,
  CALENDAR_PUSH_JOB,
  CALENDAR_WATCH_JOB,
  makeConnectCalendarWithCredentials,
  makeConnectGoogleCalendar,
  makeCreateCalendarEvent,
  makeDeleteCalendarEvent,
  makeDeleteCalendarOccurrence,
  makeDeleteRemoteCalendarEvent,
  makeDisconnectCalendar,
  makeEnqueueReminderBackfill,
  makeFindFreeSlots,
  makeGetCalendarEvent,
  makeHandleCalendarNotification,
  makeListCalendarConnections,
  makeListCalendarEvents,
  makePullCalendarChanges,
  makePushCalendarEvent,
  makeReconcileCalendars,
  makeRenewCalendarChannels,
  makeSetDefaultCalendar,
  makeUpdateCalendarEvent,
  makeUpdateCalendarOccurrence,
  makeWatchGoogleCalendar,
  type CalendarConnectionRepository,
  type CalendarEventRepository,
  type CalendarProvider,
  type CalendarProviderRegistry,
  type Clock,
  type IdGenerator,
  type JobQueue,
  type Logger,
  type UnitOfWork,
  type UserRepository,
  type makeBookingCalendarSync,
} from '@lifedeck/application'

type JobHandler = (payload: Record<string, unknown>) => Promise<void>

export type CalendarDependencies = {
  calendarEvents: CalendarEventRepository
  calendarConnections: CalendarConnectionRepository
  users: UserRepository
  googleCalendar: CalendarProvider & { authUrl(state: string): string }
  appleCalendar: CalendarProvider
  calcomCalendar: CalendarProvider
  bookingSync: ReturnType<typeof makeBookingCalendarSync>
  jobQueue: JobQueue
  unitOfWork: UnitOfWork
  ids: IdGenerator
  clock: Clock
  logger: Logger
  webhookUrl: string
}

// One adapter per provider; sync use cases resolve by connection.provider so a
// user's Google, Apple, and cal.com calendars all flow through one path.
export function calendarProviderRegistry({
  googleCalendar,
  appleCalendar,
  calcomCalendar,
}: Pick<
  CalendarDependencies,
  'googleCalendar' | 'appleCalendar' | 'calcomCalendar'
>): CalendarProviderRegistry {
  return {
    get(provider) {
      if (provider === 'google') return googleCalendar
      if (provider === 'apple') return appleCalendar
      if (provider === 'calcom') return calcomCalendar
      throw new Error(`No calendar provider registered for "${provider}".`)
    },
  }
}

export function buildCalendar({
  calendarEvents,
  calendarConnections,
  users,
  googleCalendar,
  appleCalendar,
  calcomCalendar,
  bookingSync,
  jobQueue,
  unitOfWork,
  ids,
  clock,
  logger,
  webhookUrl,
}: CalendarDependencies) {
  const providers = calendarProviderRegistry({
    googleCalendar,
    appleCalendar,
    calcomCalendar,
  })
  const pullCalendarChanges = makePullCalendarChanges({
    calendarConnections,
    calendarEvents,
    providers,
    jobQueue,
    users,
    ids,
    clock,
    logger,
    bookingSync,
  })
  const pushCalendarEvent = makePushCalendarEvent({
    calendarConnections,
    calendarEvents,
    providers,
    clock,
  })
  const deleteRemoteCalendarEvent = makeDeleteRemoteCalendarEvent({
    calendarConnections,
    providers,
    clock,
  })
  const watchGoogleCalendar = makeWatchGoogleCalendar({
    calendarConnections,
    providers,
    clock,
  })
  const reconcileCalendars = makeReconcileCalendars({
    calendarConnections,
    jobQueue,
    clock,
  })
  const renewCalendarChannels = makeRenewCalendarChannels({
    calendarConnections,
    jobQueue,
    clock,
  })
  const listCalendarEvents = makeListCalendarEvents({ calendarEvents, users })
  const jobHandlers: Record<string, JobHandler> = {
    [CALENDAR_PULL_JOB]: async payload => {
      const result = await pullCalendarChanges(String(payload.userId), {
        force: payload.force === true,
      })
      // Throwing hands the job back to the dispatcher's backoff, so a
      // transient Google failure is retried instead of being marked done.
      if (result.failed > 0) {
        throw new Error(`${result.failed} calendar connection(s) failed`)
      }
    },
    [CALENDAR_PUSH_JOB]: async payload => {
      await pushCalendarEvent(String(payload.userId), String(payload.eventId))
    },
    [CALENDAR_DELETE_JOB]: async payload => {
      await deleteRemoteCalendarEvent(
        String(payload.userId),
        String(payload.externalId),
        payload.connectionId ? String(payload.connectionId) : undefined,
      )
    },
    [CALENDAR_WATCH_JOB]: async payload => {
      await watchGoogleCalendar(String(payload.userId), webhookUrl)
    },
  }

  return {
    jobHandlers,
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
    deleteCalendarEvent: makeDeleteCalendarEvent({
      calendarEvents,
      jobQueue,
      clock,
    }),
    deleteCalendarOccurrence: makeDeleteCalendarOccurrence({
      calendarEvents,
      jobQueue,
      ids,
      clock,
    }),
    listCalendarEvents,
    findFreeSlots: makeFindFreeSlots({ users, listCalendarEvents, clock }),
    getCalendarEvent: makeGetCalendarEvent({ calendarEvents }),
    connectGoogleCalendar: makeConnectGoogleCalendar({
      calendarConnections,
      provider: googleCalendar,
      ids,
      clock,
    }),
    connectCalendarWithCredentials: makeConnectCalendarWithCredentials({
      calendarConnections,
      providers,
      ids,
      clock,
    }),
    listCalendarConnections: makeListCalendarConnections({
      calendarConnections,
    }),
    disconnectCalendar: makeDisconnectCalendar({
      calendarConnections,
      calendarEvents,
      calendarProviders: providers,
      logger,
      clock,
      unitOfWork,
    }),
    setDefaultCalendar: makeSetDefaultCalendar({
      calendarConnections,
      clock,
      unitOfWork,
    }),
    pullCalendarChanges,
    enqueueReminderBackfill: makeEnqueueReminderBackfill({
      calendarConnections,
      jobQueue,
      clock,
    }),
    pushCalendarEvent,
    watchGoogleCalendar,
    handleCalendarNotification: makeHandleCalendarNotification({
      calendarConnections,
      jobQueue,
      clock,
    }),
    googleCalendarAuthUrl: (state: string) => googleCalendar.authUrl(state),
    // Google push notifications are the primary calendar sync path, so this
    // reconcile is only the safety net for a dropped notification.
    runCalendarMaintenance: async () => {
      const [reconciled, renewed] = await Promise.all([
        reconcileCalendars(),
        renewCalendarChannels(),
      ])
      return { reconciled: reconciled.enqueued, renewed: renewed.enqueued }
    },
  }
}

// jobHandlers is wiring for the dispatcher, not part of what the routes are
// handed.
export type CalendarContainer = Omit<
  ReturnType<typeof buildCalendar>,
  'jobHandlers'
>
