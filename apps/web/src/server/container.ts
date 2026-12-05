import { type VideoProviderName } from '@lifedeck/domain'
import {
  makeAssistantTools,
  makeBookingAssistantTools,
  makeAudited,
  makeDeliverReminder,
  makeSendProactiveMessage,
  makeEnqueueDailyDigests,
  makeEnqueueDailyBriefs,
  makeSendDailyBrief,
  makeEnqueueHabitCheckins,
  makeSendHabitCheckin,
  makeEnqueueNudges,
  makeSendNudge,
  makeCreateHabit,
  makeListHabits,
  makeUpdateHabit,
  makeDeleteHabit,
  makeLogHabit,
  makeStartWhatsappPairing,
  makeGetWhatsappChannel,
  makeHandleInboundWhatsApp,
  makeHandleInAppMessage,
  makeBookingCalendarSync,
  DAILY_DIGEST_JOB,
  DAILY_BRIEF_JOB,
  HABIT_CHECKIN_JOB,
  NUDGE_JOB,
  REMINDER_JOB,
  makeDeleteUser,
  makeCheckHealth,
  makeDispatchDueJobs,
  makeExportUserData,
  makeGenerateList,
  makeGetAnalytics,
  makeSendDailyDigest,
  makeSetCarryOverMode,
  makeSetReminderPreferences,
  makeSetTimezone,
  makeSetAssistantProfile,
  makeGetAssistantHistory,
  makeClearAssistantHistory,
  makeSetAvatar,
  makeRemoveAvatar,
  type AnalyticsRepository,
  type ApiKeyRepository,
  type EmailSender,
  type KeyHasher,
  type Logger,
  type EmailVerificationRepository,
  type HealthProbe,
  type ListGenerator,
  type ListRepository,
  type MembershipRepository,
  type NotificationRepository,
  type PushDeviceRepository,
  type SessionRevocationStore,
  type PushSender,
  type IdentityTokenVerifier,
  type OAuthProvider,
  type PasswordHasher,
  type RecurringTaskRepository,
  type HabitRepository,
  type HabitLogRepository,
  type NudgeLogRepository,
  type ScheduledJobRepository,
  type ShareLinkRepository,
  type SubscriptionRepository,
  type CheckoutIntentRepository,
  type BillingCustomerRepository,
  type UsageEventLedger,
  type UsageMeter,
  type CalendarEventRepository,
  type CalendarConnectionRepository,
  type CalendarProvider,
  type ChannelIdentityRepository,
  type MessagingChannel,
  type ConversationStore,
  type WhatsappSessionWindow,
  type TurnLock,
  type Transcriber,
  type VisionReader,
  type TaskRepository,
  type SubtaskRepository,
  type UnitOfWork,
  type UserRepository,
  type FileStorage,
  type VideoMeetingProviderRegistry,
} from '@lifedeck/application'
import {
  AiSdkListGenerator,
  ConsoleEmailSender,
  createGoogleListGenerator,
  NumericCodeGenerator,
  PrismaAnalyticsRepository,
  PrismaApiKeyRepository,
  PrismaHealthProbe,
  PrismaEmailVerificationRepository,
  PrismaListRepository,
  PrismaMembershipRepository,
  PrismaNotificationRepository,
  PrismaPushDeviceRepository,
  PrismaSessionRevocationStore,
  PrismaRecurringTaskRepository,
  PrismaHabitRepository,
  PrismaHabitLogRepository,
  PrismaNudgeLogRepository,
  PrismaScheduledJobRepository,
  PrismaShareLinkRepository,
  PrismaSubscriptionRepository,
  PrismaCheckoutIntentRepository,
  PrismaBillingCustomerRepository,
  PrismaUsageEventRepository,
  PrismaCalendarEventRepository,
  PrismaCalendarConnectionRepository,
  PrismaChannelIdentityRepository,
  PrismaAuditLog,
  PrismaTaskRepository,
  PrismaSubtaskRepository,
  PrismaUserRepository,
  GoogleCalendarProvider,
  AppleCalendarProvider,
  CalcomCalendarProvider,
  OutboxJobQueue,
  QStashJobScheduler,
  NoopJobScheduler,
  createDispatchWatermark,
  createMessagingChannel,
  createAgentRunner,
  createConversationStore,
  createWhatsappSessionWindow,
  createTurnLock,
  createPairingGuessLimiter,
  createPendingActionStore,
  createTranscriber,
  createVisionReader,
  createPushSender,
  createUsageMeter,
  createProactiveSendGuard,
  Argon2PasswordHasher,
  RandomTokenGenerator,
  ResendEmailSender,
  ScryptPasswordHasher,
  Sha256KeyHasher,
  PrismaFeatureTrialRepository,
  OpenMeteoWeatherProvider,
  StubListGenerator,
  SystemClock,
  UuidGenerator,
  PrismaUnitOfWork,
  PrismaBookingRepository,
  VercelBlobStorage,
  createTransactionalClient,
  prisma,
  TeamsMeetingProvider,
  MeetMeetingProvider,
  ZoomMeetingProvider,
} from '@lifedeck/infrastructure'
import { createRedisHealthProbe } from '@/server/api/redis-health-probe'
import {
  WHATSAPP_TEMPLATES,
  whatsappTemplate,
} from '@/server/whatsapp-templates'
import { log } from '@/server/api/logger'
import { assistantTracer } from '@/server/assistant-tracer'
import { auditContainer, withRequestId } from '@/server/audit'
import { SITE_NAME, siteUrl } from '@/lib/site'
import { buildBooking, type BookingContainer } from '@/server/booking-container'
import { isFeatureEnabled } from '@/server/api/features'
import {
  buildAppleGrants,
  buildAppleIdentityVerifier,
  buildGoogleProvider,
  buildIdentity,
  type IdentityContainer,
} from '@/server/identity-container'
import { buildTasks, type TasksContainer } from '@/server/tasks-container'
import {
  buildNotifications,
  type NotificationsContainer,
} from '@/server/notifications-container'
import { buildBilling, type BillingContainer } from '@/server/billing-container'
import {
  buildCalendar,
  type CalendarContainer,
} from '@/server/calendar-container'

export type Container = IdentityContainer &
  NotificationsContainer &
  BillingContainer &
  CalendarContainer &
  TasksContainer & {
    deleteUser: ReturnType<typeof makeDeleteUser>
    exportUserData: ReturnType<typeof makeExportUserData>
    setCarryOverMode: ReturnType<typeof makeSetCarryOverMode>
    setReminderPreferences: ReturnType<typeof makeSetReminderPreferences>
    setTimezone: ReturnType<typeof makeSetTimezone>
    setAssistantProfile: ReturnType<typeof makeSetAssistantProfile>
    getAssistantHistory: ReturnType<typeof makeGetAssistantHistory>
    clearAssistantHistory: ReturnType<typeof makeClearAssistantHistory>
    setAvatar: ReturnType<typeof makeSetAvatar>
    removeAvatar: ReturnType<typeof makeRemoveAvatar>
    createHabit: ReturnType<typeof makeCreateHabit>
    listHabits: ReturnType<typeof makeListHabits>
    updateHabit: ReturnType<typeof makeUpdateHabit>
    deleteHabit: ReturnType<typeof makeDeleteHabit>
    logHabit: ReturnType<typeof makeLogHabit>
    sendHabitCheckin: ReturnType<typeof makeSendHabitCheckin>
    sendNudge: ReturnType<typeof makeSendNudge>
    getAnalytics: ReturnType<typeof makeGetAnalytics>
    generateList: ReturnType<typeof makeGenerateList>
    sendDailyDigest: ReturnType<typeof makeSendDailyDigest>
    sendDailyBrief: ReturnType<typeof makeSendDailyBrief>
    checkHealth: ReturnType<typeof makeCheckHealth>
    dispatchDueJobs: ReturnType<typeof makeDispatchDueJobs>
    hasDueJobs: (now: Date) => Promise<boolean>
    runScheduledFanOut: () => Promise<{
      digests: number
      briefs: number
      checkins: number
      nudges: number
    }>
    startWhatsappPairing: ReturnType<typeof makeStartWhatsappPairing>
    getWhatsappChannel: ReturnType<typeof makeGetWhatsappChannel>
    handleInboundWhatsApp: ReturnType<typeof makeHandleInboundWhatsApp>
    handleInAppMessage: ReturnType<typeof makeHandleInAppMessage>
    booking: BookingContainer
  }

type Repositories = {
  tasks: TaskRepository
  subtasks: SubtaskRepository
  users: UserRepository
  lists: ListRepository
  recurringTasks: RecurringTaskRepository
  habits: HabitRepository
  habitLogs: HabitLogRepository
  nudgeLogs: NudgeLogRepository
  shareLinks: ShareLinkRepository
  memberships: MembershipRepository
  emailVerifications: EmailVerificationRepository
  analytics: AnalyticsRepository
  notifications: NotificationRepository
  pushDevices: PushDeviceRepository
  sessions: SessionRevocationStore
  apiKeys: ApiKeyRepository
  scheduledJobs: ScheduledJobRepository
  subscriptions: SubscriptionRepository
  checkoutIntents: CheckoutIntentRepository
  billingCustomers: BillingCustomerRepository
  usageEvents: UsageEventLedger
  calendarEvents: CalendarEventRepository
  calendarConnections: CalendarConnectionRepository
  channelIdentities: ChannelIdentityRepository
}

type Services = {
  hasher: PasswordHasher
  keyHasher: KeyHasher
  emailSender: EmailSender
  oauth: OAuthProvider
  appleIdentity: IdentityTokenVerifier
  listGenerator: ListGenerator
  healthProbes: HealthProbe[]
  fileStorage: FileStorage
  usageMeter: UsageMeter
  googleCalendar: CalendarProvider & { authUrl(state: string): string }
  appleCalendar: CalendarProvider
  calcomCalendar: CalendarProvider
  messaging: MessagingChannel
  conversations: ConversationStore
  whatsappSession: WhatsappSessionWindow
  turnLock: TurnLock
  transcriber: Transcriber
  visionReader: VisionReader
  push: PushSender
}

function build(
  {
    tasks,
    subtasks,
    users,
    lists,
    recurringTasks,
    habits,
    habitLogs,
    nudgeLogs,
    shareLinks,
    memberships,
    emailVerifications,
    analytics,
    notifications,
    pushDevices,
    sessions,
    apiKeys,
    scheduledJobs,
    subscriptions,
    checkoutIntents,
    billingCustomers,
    usageEvents,
    calendarEvents,
    calendarConnections,
    channelIdentities,
  }: Repositories,
  {
    hasher,
    keyHasher,
    emailSender,
    oauth,
    appleIdentity,
    listGenerator,
    healthProbes,
    fileStorage,
    usageMeter,
    googleCalendar,
    appleCalendar,
    calcomCalendar,
    messaging,
    conversations,
    whatsappSession,
    turnLock,
    transcriber,
    visionReader,
    push,
  }: Services,
  unitOfWork: UnitOfWork,
  db: ReturnType<typeof createTransactionalClient>,
): Container {
  const clock = new SystemClock()
  const ids = new UuidGenerator()
  const tokens = new RandomTokenGenerator()
  const codes = new NumericCodeGenerator()
  // Event-driven dispatch: when QStash is configured, each enqueued job gets a
  // wake published at its run time so the dispatch route fires within seconds,
  // letting the database autosuspend between real work instead of being pinned
  // awake by a minute-by-minute poll. Without a token it degrades to the
  // periodic fallback cron. Publish failures are swallowed (best-effort).
  const qstashToken = process.env.QSTASH_TOKEN?.trim()
  const cronSecret = process.env.CRON_SECRET?.trim()
  const jobScheduler =
    qstashToken && cronSecret
      ? new QStashJobScheduler({
          // QStash is multi-region; QSTASH_URL points at the token's region.
          // Default (qstash.upstash.io) is EU, so a US token needs QSTASH_URL.
          baseUrl:
            process.env.QSTASH_URL?.trim() || 'https://qstash.upstash.io',
          token: qstashToken,
          destinationUrl: `${siteUrl()}/api/v1/internal/dispatch-jobs`,
          forwardAuthorization: `Bearer ${cronSecret}`,
          fetchFn: fetch,
          onError: error =>
            log('warn', 'qstash_schedule_wake_failed', {
              error: error instanceof Error ? error.message : String(error),
            }),
        })
      : new NoopJobScheduler()
  // Redis-side mirror of "when is the next job due". The fallback cron reads it
  // before touching Postgres, so an empty queue never wakes a suspended compute.
  // Fails open: without Redis, or on any error, the sweep runs as before.
  const dispatchWatermark = createDispatchWatermark(error =>
    log('warn', 'dispatch_watermark_failed', {
      error: error instanceof Error ? error.message : String(error),
    }),
  )
  const jobQueue = new OutboxJobQueue(
    scheduledJobs,
    ids,
    clock,
    jobScheduler,
    dispatchWatermark,
  )
  const appLogger: Logger = {
    error: (message, meta) => log('error', message, meta),
    warn: (message, meta) => log('warn', message, meta),
    info: (message, meta) => log('info', message, meta),
  }
  const audited = makeAudited({
    auditLog: withRequestId(new PrismaAuditLog(db)),
    ids,
    clock,
    logger: appLogger,
  })
  const { jobHandlers: calendarJobHandlers, ...calendar } = buildCalendar({
    calendarEvents,
    calendarConnections,
    users,
    googleCalendar,
    appleCalendar,
    calcomCalendar,
    bookingSync: makeBookingCalendarSync({
      bookings: new PrismaBookingRepository(db),
      jobQueue,
      unitOfWork,
      clock,
      logger: appLogger,
    }),
    jobQueue,
    unitOfWork,
    ids,
    clock,
    logger: appLogger,
    webhookUrl: `${siteUrl()}/api/v1/webhooks/google`,
  })
  const {
    listCalendarEvents,
    findFreeSlots,
    createCalendarEvent,
    updateCalendarEvent,
    updateCalendarOccurrence,
    deleteCalendarEvent,
    deleteCalendarOccurrence,
    pullCalendarChanges,
    pushCalendarEvent,
  } = calendar
  // Single path for assistant-initiated WhatsApp; V3's brief/nudge/check-in
  // reuse it. Reminders delegate their WhatsApp delivery here.
  const sendProactiveMessage = makeSendProactiveMessage({
    channelIdentities,
    messaging,
    whatsappSession,
    logger: appLogger,
  })
  // Every in-app notification goes through publishNotification, so push
  // mirrors the bell without each use case having to know push exists.
  const { publishNotification, ...notificationCenter } = buildNotifications({
    notifications,
    pushDevices,
    push,
    ids,
    clock,
    logger: appLogger,
  })
  const taskBoard = buildTasks({
    tasks,
    subtasks,
    lists,
    memberships,
    recurringTasks,
    shareLinks,
    users,
    emailSender,
    publishNotification,
    tokens,
    ids,
    clock,
    unitOfWork,
  })
  const {
    getDailyBoard,
    listUserLists,
    listListTasks,
    createTask,
    updateTask,
    deleteTask,
    bringTaskToToday,
    createList,
    createSubtask,
    updateSubtask,
  } = taskBoard
  const sendDailyDigest = makeSendDailyDigest({
    getDailyBoard,
    users,
    emailSender,
    clock,
  })
  const deliverReminder = makeDeliverReminder({
    calendarEvents,
    notifications,
    publishNotification,
    users,
    emailSender,
    sendProactiveMessage,
    jobQueue,
    ids,
    clock,
    reminderTemplate: whatsappTemplate(WHATSAPP_TEMPLATES.reminder),
  })
  const enqueueDailyDigests = makeEnqueueDailyDigests({
    users,
    jobQueue,
    clock,
  })
  const enqueueDailyBriefs = makeEnqueueDailyBriefs({
    users,
    jobQueue,
    clock,
  })
  const enqueueHabitCheckins = makeEnqueueHabitCheckins({
    habits,
    users,
    jobQueue,
    clock,
  })
  const nudgeHour = Number(process.env.NUDGE_HOUR?.trim()) || 18
  const enqueueNudges = makeEnqueueNudges({
    users,
    jobQueue,
    clock,
    nudgeHour,
  })
  const runScheduledFanOut = async () => {
    const [digests, briefs, checkins, nudges] = await Promise.all([
      enqueueDailyDigests(),
      enqueueDailyBriefs(),
      enqueueHabitCheckins(),
      enqueueNudges(),
    ])
    return {
      digests: digests.enqueued,
      briefs: briefs.enqueued,
      checkins: checkins.enqueued,
      nudges: nudges.enqueued,
    }
  }
  const featureTrials = new PrismaFeatureTrialRepository(db)
  const appleGrants = buildAppleGrants(db)
  const { gateways, ...billing } = buildBilling({
    users,
    subscriptions,
    checkoutIntents,
    billingCustomers,
    usageEvents,
    usageMeter,
    featureTrials,
    ids,
    clock,
  })
  const { consumeCredits, refundCredits } = billing
  const entitlementService = billing.entitlements
  const weatherProvider = new OpenMeteoWeatherProvider()
  const setAssistantProfile = makeSetAssistantProfile({ users })
  const proactiveDailyCap = Number(process.env.PROACTIVE_DAILY_CAP?.trim()) || 3
  const proactiveSendGuard = createProactiveSendGuard(proactiveDailyCap)
  const sendDailyBrief = makeSendDailyBrief({
    users,
    entitlements: entitlementService,
    getDailyBoard,
    listCalendarEvents,
    weather: weatherProvider,
    sendProactiveMessage,
    sendGuard: proactiveSendGuard,
    publishNotification,
    ids,
    clock,
    briefTemplate: whatsappTemplate(WHATSAPP_TEMPLATES.dailyBrief),
  })

  const createHabit = makeCreateHabit({
    habits,
    users,
    entitlements: entitlementService,
    ids,
    clock,
  })
  const listHabits = makeListHabits({ habits, habitLogs, users, clock })
  const updateHabit = makeUpdateHabit({ habits, habitLogs, users, clock })
  const deleteHabit = makeDeleteHabit({ habits })
  const logHabit = makeLogHabit({ habits, habitLogs, users, ids, clock })
  const sendHabitCheckin = makeSendHabitCheckin({
    habits,
    habitLogs,
    users,
    entitlements: entitlementService,
    sendProactiveMessage,
    sendGuard: proactiveSendGuard,
    publishNotification,
    conversations,
    ids,
    clock,
    checkinTemplate: whatsappTemplate(WHATSAPP_TEMPLATES.habitCheckin),
  })
  const sendNudge = makeSendNudge({
    users,
    entitlements: entitlementService,
    getDailyBoard,
    nudgeLogs,
    sendProactiveMessage,
    sendGuard: proactiveSendGuard,
    publishNotification,
    conversations,
    ids,
    clock,
    nudgeTemplate: whatsappTemplate(WHATSAPP_TEMPLATES.nudge),
  })

  const booking = buildBooking({
    db,
    featureTrials,
    users,
    emailSender,
    entitlements: entitlementService,
    jobQueue,
    unitOfWork,
    ids,
    clock,
    logger: appLogger,
    listCalendarEvents,
    pullCalendarChanges,
    createCalendarEvent,
    updateCalendarEvent,
    deleteCalendarEvent,
    calendarEvents,
    pushCalendarEvent,
    publishNotification,
    videoProviders: buildVideoProviders(),
    appUrl: siteUrl(),
    env: process.env,
  })
  const dispatchDueJobs = makeDispatchDueJobs({
    scheduledJobs,
    clock,
    watermark: dispatchWatermark,
    logger: appLogger,
    handlers: {
      [DAILY_DIGEST_JOB]: async payload => {
        await sendDailyDigest(String(payload.userId))
      },
      [DAILY_BRIEF_JOB]: async payload => {
        await sendDailyBrief(String(payload.userId))
      },
      [HABIT_CHECKIN_JOB]: async payload => {
        await sendHabitCheckin(String(payload.userId), String(payload.habitId))
      },
      [NUDGE_JOB]: async payload => {
        await sendNudge(String(payload.userId))
      },
      ...calendarJobHandlers,
      [REMINDER_JOB]: async payload => {
        await deliverReminder(
          String(payload.eventId),
          String(payload.userId),
          Number(payload.minutesBefore),
          payload.occurrenceStart ? String(payload.occurrenceStart) : undefined,
        )
      },
      ...booking.jobHandlers,
    },
  })
  const bookingAssistantTools = makeBookingAssistantTools({
    users,
    clock,
    appUrl: siteUrl(),
    getBookingSetup: booking.getSetup,
    listBookingClients: booking.listClients,
    upsertBookingClient: booking.upsertClient,
    listHostBookingSlots: booking.listHostSlots,
    listBookings: booking.listBookings,
    createBookingForClient: booking.createForClient,
    cancelBooking: booking.cancel,
    rescheduleBooking: booking.reschedule,
    bookingSeries: booking.series,
  })
  const assistantTools = makeAssistantTools({
    users,
    clock,
    weather: weatherProvider,
    getDailyBoard,
    listUserLists,
    listListTasks,
    listCalendarEvents,
    findFreeSlots,
    createTask,
    updateTask,
    deleteTask,
    bringTaskToToday,
    createList,
    createSubtask,
    updateSubtask,
    createCalendarEvent,
    updateCalendarEvent,
    updateCalendarOccurrence,
    deleteCalendarOccurrence,
    deleteCalendarEvent,
    setAssistantProfile,
    createHabit,
    listHabits,
    logHabit,
    booking: bookingAssistantTools,
  })
  const agent = createAgentRunner(assistantTools, {
    disabled: isFeatureEnabled('booking') ? [] : ['booking'],
    pendingActions: createPendingActionStore(),
    tracer: assistantTracer,
  })
  const identity = buildIdentity({
    users,
    emailVerifications,
    sessions,
    apiKeys,
    hasher,
    keyHasher,
    emailSender,
    oauth,
    appleIdentity,
    appleGrants,
    tokens,
    codes,
    ids,
    clock,
    unitOfWork,
  })
  return auditContainer(audited, {
    ...taskBoard,
    ...notificationCenter,
    ...identity,
    deleteUser: makeDeleteUser({
      users,
      conversations,
      subscriptions,
      gateways,
      appleGrants,
    }),
    exportUserData: makeExportUserData({
      users,
      lists,
      tasks,
      recurringTasks,
      shareLinks,
      notifications,
      apiKeys,
      subscriptions,
      calendarEvents,
      channelIdentities,
      booking: booking.repos,
    }),
    setCarryOverMode: makeSetCarryOverMode({ users }),
    setReminderPreferences: makeSetReminderPreferences({ users }),
    setTimezone: makeSetTimezone({ users }),
    setAssistantProfile,
    getAssistantHistory: makeGetAssistantHistory({ conversations }),
    clearAssistantHistory: makeClearAssistantHistory({ conversations }),
    setAvatar: makeSetAvatar({ users, fileStorage }),
    removeAvatar: makeRemoveAvatar({ users, fileStorage }),
    createHabit,
    listHabits,
    updateHabit,
    deleteHabit,
    logHabit,
    sendHabitCheckin,
    sendNudge,
    getAnalytics: makeGetAnalytics({
      analytics,
      habits,
      habitLogs,
      users,
      clock,
    }),
    generateList: makeGenerateList({ generator: listGenerator }),
    sendDailyDigest,
    sendDailyBrief,
    checkHealth: makeCheckHealth({
      probes: healthProbes,
      clock,
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
    }),
    dispatchDueJobs,
    hasDueJobs: (now: Date) => dispatchWatermark.hasWorkBefore(now),
    ...billing,
    ...calendar,
    runScheduledFanOut,
    startWhatsappPairing: makeStartWhatsappPairing({
      channelIdentities,
      codes,
      ids,
      clock,
    }),
    getWhatsappChannel: makeGetWhatsappChannel({ channelIdentities }),
    handleInboundWhatsApp: makeHandleInboundWhatsApp({
      channelIdentities,
      users,
      messaging,
      entitlements: entitlementService,
      consumeCredits,
      refundCredits,
      agent,
      conversations,
      transcriber,
      visionReader,
      clock,
      logger: appLogger,
      whatsappSession,
      turnLock,
      pairingGuesses: createPairingGuessLimiter(),
    }),
    handleInAppMessage: makeHandleInAppMessage({
      entitlements: entitlementService,
      consumeCredits,
      refundCredits,
      agent,
      conversations,
      transcriber,
      visionReader,
      logger: appLogger,
      turnLock,
    }),
    booking,
  })
}

function buildListGenerator(): ListGenerator {
  // Prefer a direct Gemini key (no AI Gateway credits required); fall back to
  // an AI Gateway model string, then to the offline stub.
  const geminiKey = process.env.GEMINI_API_KEY?.trim()
  if (geminiKey) {
    return createGoogleListGenerator({
      apiKey: geminiKey,
      modelId: process.env.GEMINI_MODEL_ID?.trim() || undefined,
    })
  }
  const model = process.env.AI_MODEL?.trim()
  if (model) {
    return new AiSdkListGenerator(model)
  }
  return new StubListGenerator()
}

function buildHealthProbes(): HealthProbe[] {
  const probes: HealthProbe[] = [new PrismaHealthProbe(prisma)]
  const redisProbe = createRedisHealthProbe()
  if (redisProbe) {
    probes.push(redisProbe)
  }
  return probes
}

function buildEmailSender(): EmailSender {
  const apiKey = process.env.RESEND_API_KEY
  if (apiKey) {
    const from =
      process.env.EMAIL_FROM ?? `${SITE_NAME} <onboarding@resend.dev>`
    return new ResendEmailSender(apiKey, from, SITE_NAME)
  }
  return new ConsoleEmailSender()
}

export function googleCalendarRedirectUri(): string {
  return (
    process.env.GOOGLE_CALENDAR_REDIRECT_URI ??
    `${siteUrl()}/api/v1/calendar/google/callback`
  )
}

function buildGoogleCalendarProvider(): GoogleCalendarProvider {
  return new GoogleCalendarProvider({
    clientId: process.env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    redirectUri: googleCalendarRedirectUri(),
  })
}

export function videoRedirectUri(provider: VideoProviderName): string {
  return `${siteUrl()}/api/v1/booking/video/${provider}/callback`
}

// A provider without app credentials stays off, so the host never sees a
// button that leads to a broken consent screen.
function buildVideoProviders(): VideoMeetingProviderRegistry {
  const zoomId = process.env.ZOOM_CLIENT_ID?.trim()
  const zoomSecret = process.env.ZOOM_CLIENT_SECRET?.trim()
  const teamsId = process.env.MICROSOFT_CLIENT_ID?.trim()
  const teamsSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim()
  const googleId = process.env.GOOGLE_CLIENT_ID?.trim()
  const googleSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
  const providers = {
    zoom:
      zoomId && zoomSecret
        ? new ZoomMeetingProvider({
            clientId: zoomId,
            clientSecret: zoomSecret,
            redirectUri: videoRedirectUri('zoom'),
          })
        : null,
    teams:
      teamsId && teamsSecret
        ? new TeamsMeetingProvider({
            clientId: teamsId,
            clientSecret: teamsSecret,
            redirectUri: videoRedirectUri('teams'),
          })
        : null,
    meet:
      googleId && googleSecret
        ? new MeetMeetingProvider({
            clientId: googleId,
            clientSecret: googleSecret,
            redirectUri: videoRedirectUri('meet'),
          })
        : null,
  }
  return {
    get: provider => providers[provider],
  }
}

let container: Container | null = null

export function getContainer(): Container {
  if (!container) {
    const db = createTransactionalClient(prisma)
    container = build(
      {
        tasks: new PrismaTaskRepository(db),
        subtasks: new PrismaSubtaskRepository(db),
        users: new PrismaUserRepository(db),
        lists: new PrismaListRepository(db),
        recurringTasks: new PrismaRecurringTaskRepository(db),
        habits: new PrismaHabitRepository(db),
        habitLogs: new PrismaHabitLogRepository(db),
        nudgeLogs: new PrismaNudgeLogRepository(db),
        shareLinks: new PrismaShareLinkRepository(db),
        memberships: new PrismaMembershipRepository(db),
        emailVerifications: new PrismaEmailVerificationRepository(db),
        analytics: new PrismaAnalyticsRepository(db),
        notifications: new PrismaNotificationRepository(db),
        pushDevices: new PrismaPushDeviceRepository(db),
        sessions: new PrismaSessionRevocationStore(db),
        apiKeys: new PrismaApiKeyRepository(db),
        scheduledJobs: new PrismaScheduledJobRepository(db),
        subscriptions: new PrismaSubscriptionRepository(db),
        checkoutIntents: new PrismaCheckoutIntentRepository(db),
        billingCustomers: new PrismaBillingCustomerRepository(db),
        usageEvents: new PrismaUsageEventRepository(db),
        calendarEvents: new PrismaCalendarEventRepository(db),
        calendarConnections: new PrismaCalendarConnectionRepository(db),
        channelIdentities: new PrismaChannelIdentityRepository(db),
      },
      {
        hasher: new Argon2PasswordHasher(new ScryptPasswordHasher()),
        keyHasher: new Sha256KeyHasher(),
        emailSender: buildEmailSender(),
        oauth: buildGoogleProvider(),
        appleIdentity: buildAppleIdentityVerifier(),
        listGenerator: buildListGenerator(),
        healthProbes: buildHealthProbes(),
        fileStorage: new VercelBlobStorage(),
        usageMeter: createUsageMeter(),
        googleCalendar: buildGoogleCalendarProvider(),
        appleCalendar: new AppleCalendarProvider({
          baseUrl: process.env.APPLE_CALDAV_BASE_URL?.trim() || undefined,
        }),
        calcomCalendar: new CalcomCalendarProvider({
          apiBaseUrl: process.env.CALCOM_API_BASE_URL?.trim() || undefined,
        }),
        messaging: createMessagingChannel(),
        conversations: createConversationStore(),
        whatsappSession: createWhatsappSessionWindow(),
        turnLock: createTurnLock(),
        transcriber: createTranscriber(),
        visionReader: createVisionReader(),
        push: createPushSender(),
      },
      new PrismaUnitOfWork(prisma),
      db,
    )
  }
  return container
}
