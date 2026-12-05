import { type VideoProviderName } from '@lifedeck/domain'
import {
  makeAudited,
  makePurgeAuditEvents,
  type Audited,
  makeDeliverReminder,
  makeSendProactiveMessage,
  makeEnqueueDailyDigests,
  makeEnqueueDailyBriefs,
  makeSendDailyBrief,
  makeEnqueueNudges,
  makeSendNudge,
  makeBookingCalendarSync,
  DAILY_DIGEST_JOB,
  DAILY_BRIEF_JOB,
  NUDGE_JOB,
  REMINDER_JOB,
  makeDeleteUser,
  makeRevokeProviderGrants,
  makeCheckHealth,
  makeDispatchDueJobs,
  makeExportUserData,
  makeGenerateList,
  makeGetAnalytics,
  makeSendDailyDigest,
  makeSetCarryOverMode,
  makeSetReminderPreferences,
  makeSetTimezone,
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
  PrismaVideoConnectionRepository,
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
  createConversationStore,
  createWhatsappSessionWindow,
  createTurnLock,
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
import { auditContainer, withRequestId } from '@/server/audit'
import { SITE_NAME, siteUrl } from '@/lib/site'
import { buildBooking, type BookingContainer } from '@/server/booking-container'
import {
  buildAppleGrants,
  buildAppleIdentityVerifier,
  buildGoogleProvider,
  buildIdentity,
  type IdentityContainer,
} from '@/server/identity-container'
import { buildTasks, type TasksContainer } from '@/server/tasks-container'
import { buildHabits, type HabitsContainer } from '@/server/habits-container'
import {
  buildAssistant,
  type AssistantContainer,
} from '@/server/assistant-container'
import {
  buildNotifications,
  type NotificationsContainer,
} from '@/server/notifications-container'
import { buildBilling, type BillingContainer } from '@/server/billing-container'
import {
  buildCalendar,
  calendarProviderRegistry,
  type CalendarContainer,
} from '@/server/calendar-container'
import { loadConfig, type AppConfig } from '@/server/config'

export type Container = IdentityContainer &
  NotificationsContainer &
  BillingContainer &
  CalendarContainer &
  HabitsContainer &
  AssistantContainer &
  TasksContainer & {
    deleteUser: ReturnType<typeof makeDeleteUser>
    exportUserData: ReturnType<typeof makeExportUserData>
    setCarryOverMode: ReturnType<typeof makeSetCarryOverMode>
    setReminderPreferences: ReturnType<typeof makeSetReminderPreferences>
    setTimezone: ReturnType<typeof makeSetTimezone>
    setAvatar: ReturnType<typeof makeSetAvatar>
    removeAvatar: ReturnType<typeof makeRemoveAvatar>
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
    booking: BookingContainer
    recordAudit: Audited['record']
    purgeAuditEvents: ReturnType<typeof makePurgeAuditEvents>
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
  config: AppConfig,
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
  const { qstashToken, qstashUrl, cronSecret } = config.jobs
  const jobScheduler =
    qstashToken && cronSecret
      ? new QStashJobScheduler({
          baseUrl: qstashUrl,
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
  const auditLog = new PrismaAuditLog(db)
  const audited = makeAudited({
    auditLog: withRequestId(auditLog),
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
  const { nudgeHour, dailyCap: proactiveDailyCap } = config.proactive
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
  const appleGrants = buildAppleGrants(db, config.apple)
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

  const {
    jobHandlers: habitJobHandlers,
    enqueueHabitCheckins,
    ...habitTracker
  } = buildHabits({
    habits,
    habitLogs,
    users,
    entitlements: entitlementService,
    sendProactiveMessage,
    sendGuard: proactiveSendGuard,
    publishNotification,
    conversations,
    jobQueue,
    ids,
    clock,
    checkinTemplate: whatsappTemplate(WHATSAPP_TEMPLATES.habitCheckin),
  })
  const { createHabit, listHabits, logHabit } = habitTracker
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

  const videoProviders = buildVideoProviders(config)
  const videoConnections = new PrismaVideoConnectionRepository(db)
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
    videoProviders,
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
      ...habitJobHandlers,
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
  const assistant = buildAssistant({
    users,
    channelIdentities,
    conversations,
    messaging,
    whatsappSession,
    turnLock,
    transcriber,
    visionReader,
    weather: weatherProvider,
    entitlements: entitlementService,
    consumeCredits,
    refundCredits,
    codes,
    ids,
    clock,
    logger: appLogger,
    appUrl: siteUrl(),
    booking,
    tools: {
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
      createHabit,
      listHabits,
      logHabit,
    },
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
    ...assistant,
    deleteUser: makeDeleteUser({
      users,
      conversations,
      subscriptions,
      gateways,
      appleGrants,
      revokeProviderGrants: makeRevokeProviderGrants({
        calendarConnections,
        calendarProviders: calendarProviderRegistry({
          googleCalendar,
          appleCalendar,
          calcomCalendar,
        }),
        videoConnections,
        videoProviders,
        logger: appLogger,
      }),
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
      subtasks,
      account: {
        habits,
        habitLogs,
        memberships,
        calendarConnections,
        videoConnections,
        pushDevices,
        conversations,
        featureTrials,
        auditTrail: auditLog,
      },
    }),
    setCarryOverMode: makeSetCarryOverMode({ users }),
    setReminderPreferences: makeSetReminderPreferences({ users }),
    setTimezone: makeSetTimezone({ users }),
    setAvatar: makeSetAvatar({ users, fileStorage }),
    removeAvatar: makeRemoveAvatar({ users, fileStorage }),
    ...habitTracker,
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
      version: config.release,
    }),
    dispatchDueJobs,
    hasDueJobs: (now: Date) => dispatchWatermark.hasWorkBefore(now),
    ...billing,
    ...calendar,
    runScheduledFanOut,
    booking,
    recordAudit: audited.record,
    purgeAuditEvents: makePurgeAuditEvents({
      retention: auditLog,
      clock,
      retentionDays: config.audit.retentionDays,
    }),
  })
}

function buildListGenerator({ ai }: AppConfig): ListGenerator {
  // Prefer a direct Gemini key (no AI Gateway credits required); fall back to
  // an AI Gateway model string, then to the offline stub.
  if (ai.geminiApiKey) {
    return createGoogleListGenerator({
      apiKey: ai.geminiApiKey,
      modelId: ai.geminiModelId,
    })
  }
  if (ai.gatewayModel) {
    return new AiSdkListGenerator(ai.gatewayModel)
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

function buildEmailSender({ email }: AppConfig): EmailSender {
  if (!email.resendApiKey) {
    return new ConsoleEmailSender()
  }
  const from = email.from ?? `${SITE_NAME} <onboarding@resend.dev>`
  return new ResendEmailSender(email.resendApiKey, from, SITE_NAME)
}

export function googleCalendarRedirectUri(
  config: AppConfig = loadConfig(),
): string {
  return (
    config.google.calendarRedirectUri ??
    `${siteUrl()}/api/v1/calendar/google/callback`
  )
}

function buildGoogleCalendarProvider(
  config: AppConfig,
): GoogleCalendarProvider {
  return new GoogleCalendarProvider({
    clientId: config.google.clientId ?? '',
    clientSecret: config.google.clientSecret ?? '',
    redirectUri: googleCalendarRedirectUri(config),
  })
}

export function videoRedirectUri(provider: VideoProviderName): string {
  return `${siteUrl()}/api/v1/booking/video/${provider}/callback`
}

// A provider without app credentials stays off, so the host never sees a
// button that leads to a broken consent screen.
function buildVideoProviders({
  zoom,
  microsoft,
  google,
}: AppConfig): VideoMeetingProviderRegistry {
  const { clientId: zoomId, clientSecret: zoomSecret } = zoom
  const { clientId: teamsId, clientSecret: teamsSecret } = microsoft
  const { clientId: googleId, clientSecret: googleSecret } = google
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
    const config = loadConfig()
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
        emailSender: buildEmailSender(config),
        oauth: buildGoogleProvider(config.google),
        appleIdentity: buildAppleIdentityVerifier(),
        listGenerator: buildListGenerator(config),
        healthProbes: buildHealthProbes(),
        fileStorage: new VercelBlobStorage(),
        usageMeter: createUsageMeter(),
        googleCalendar: buildGoogleCalendarProvider(config),
        appleCalendar: new AppleCalendarProvider({
          baseUrl: config.apple.caldavBaseUrl,
        }),
        calcomCalendar: new CalcomCalendarProvider({
          apiBaseUrl: config.calcom.apiBaseUrl,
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
      config,
    )
  }
  return container
}
