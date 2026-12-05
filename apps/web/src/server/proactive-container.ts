import {
  DAILY_BRIEF_JOB,
  DAILY_DIGEST_JOB,
  NUDGE_JOB,
  REMINDER_JOB,
  makeDeliverReminder,
  makeEnqueueDailyBriefs,
  makeEnqueueDailyDigests,
  makeEnqueueNudges,
  makeSendDailyBrief,
  makeSendDailyDigest,
  makeSendNudge,
  makeSendProactiveMessage,
  type CalendarEventRepository,
  type ChannelIdentityRepository,
  type Clock,
  type ConversationStore,
  type EmailSender,
  type EntitlementService,
  type IdGenerator,
  type JobQueue,
  type Logger,
  type MessagingChannel,
  type NotificationRepository,
  type NudgeLogRepository,
  type UserRepository,
  type WeatherProvider,
  type WhatsappSessionWindow,
  type makeGetDailyBoard,
  type makeListCalendarEvents,
  type makePublishNotification,
} from '@lifedeck/application'
import { createProactiveSendGuard } from '@lifedeck/infrastructure'
import type { AppConfig } from '@/server/config'
import {
  WHATSAPP_TEMPLATES,
  whatsappTemplate,
} from '@/server/whatsapp-templates'

type JobHandler = (payload: Record<string, unknown>) => Promise<void>
type Enqueue = () => Promise<{ enqueued: number }>

export type ProactiveDependencies = {
  users: UserRepository
  channelIdentities: ChannelIdentityRepository
  calendarEvents: CalendarEventRepository
  notifications: NotificationRepository
  nudgeLogs: NudgeLogRepository
  conversations: ConversationStore
  messaging: MessagingChannel
  whatsappSession: WhatsappSessionWindow
  emailSender: EmailSender
  weather: WeatherProvider
  entitlements: EntitlementService
  getDailyBoard: ReturnType<typeof makeGetDailyBoard>
  listCalendarEvents: ReturnType<typeof makeListCalendarEvents>
  publishNotification: ReturnType<typeof makePublishNotification>
  jobQueue: JobQueue
  ids: IdGenerator
  clock: Clock
  logger: Logger
  proactive: AppConfig['proactive']
  redis: AppConfig['redis']
}

// Everything the assistant sends without being asked: the morning brief, the
// email digest, nudges and calendar reminders, plus the jobs that fan them out.
export function buildProactive({
  users,
  channelIdentities,
  calendarEvents,
  notifications,
  nudgeLogs,
  conversations,
  messaging,
  whatsappSession,
  emailSender,
  weather,
  entitlements,
  getDailyBoard,
  listCalendarEvents,
  publishNotification,
  jobQueue,
  ids,
  clock,
  logger,
  proactive: { nudgeHour, dailyCap },
  redis,
}: ProactiveDependencies) {
  // The single path for assistant-initiated WhatsApp, reminders included.
  const sendProactiveMessage = makeSendProactiveMessage({
    channelIdentities,
    messaging,
    whatsappSession,
    logger,
  })
  const sendGuard = createProactiveSendGuard(redis, dailyCap)
  const sendDailyDigest = makeSendDailyDigest({
    getDailyBoard,
    users,
    emailSender,
    clock,
  })
  const sendDailyBrief = makeSendDailyBrief({
    users,
    entitlements,
    getDailyBoard,
    listCalendarEvents,
    weather,
    sendProactiveMessage,
    sendGuard,
    publishNotification,
    ids,
    clock,
    briefTemplate: whatsappTemplate(WHATSAPP_TEMPLATES.dailyBrief),
  })
  const sendNudge = makeSendNudge({
    users,
    entitlements,
    getDailyBoard,
    nudgeLogs,
    sendProactiveMessage,
    sendGuard,
    publishNotification,
    conversations,
    ids,
    clock,
    nudgeTemplate: whatsappTemplate(WHATSAPP_TEMPLATES.nudge),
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
  const enqueueDailyBriefs = makeEnqueueDailyBriefs({ users, jobQueue, clock })
  const enqueueNudges = makeEnqueueNudges({ users, jobQueue, clock, nudgeHour })
  const jobHandlers: Record<string, JobHandler> = {
    [DAILY_DIGEST_JOB]: async payload => {
      await sendDailyDigest(String(payload.userId))
    },
    [DAILY_BRIEF_JOB]: async payload => {
      await sendDailyBrief(String(payload.userId))
    },
    [NUDGE_JOB]: async payload => {
      await sendNudge(String(payload.userId))
    },
    [REMINDER_JOB]: async payload => {
      await deliverReminder(
        String(payload.eventId),
        String(payload.userId),
        Number(payload.minutesBefore),
        payload.occurrenceStart ? String(payload.occurrenceStart) : undefined,
      )
    },
  }
  // Habit check-ins are enqueued by the habits module, which itself needs the
  // sender built here, so the fan-out takes that one step from its caller.
  const scheduledFanOut = (enqueueHabitCheckins: Enqueue) => async () => {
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
  return {
    sendProactiveMessage,
    sendGuard,
    sendDailyDigest,
    sendDailyBrief,
    sendNudge,
    jobHandlers,
    scheduledFanOut,
  }
}
