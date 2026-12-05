import {
  HABIT_CHECKIN_JOB,
  makeCreateHabit,
  makeDeleteHabit,
  makeEnqueueHabitCheckins,
  makeListHabits,
  makeLogHabit,
  makeSendHabitCheckin,
  makeUpdateHabit,
  type Clock,
  type ConversationStore,
  type EntitlementService,
  type HabitLogRepository,
  type HabitRepository,
  type IdGenerator,
  type JobQueue,
  type UserRepository,
  type makePublishNotification,
  type makeSendProactiveMessage,
} from '@lifedeck/application'

type JobHandler = (payload: Record<string, unknown>) => Promise<void>

type SendHabitCheckinDependencies = Parameters<typeof makeSendHabitCheckin>[0]

export type HabitsDependencies = {
  habits: HabitRepository
  habitLogs: HabitLogRepository
  users: UserRepository
  entitlements: EntitlementService
  sendProactiveMessage: ReturnType<typeof makeSendProactiveMessage>
  sendGuard: SendHabitCheckinDependencies['sendGuard']
  publishNotification: ReturnType<typeof makePublishNotification>
  conversations: ConversationStore
  jobQueue: JobQueue
  ids: IdGenerator
  clock: Clock
  checkinTemplate: SendHabitCheckinDependencies['checkinTemplate']
}

export function buildHabits({
  habits,
  habitLogs,
  users,
  entitlements,
  sendProactiveMessage,
  sendGuard,
  publishNotification,
  conversations,
  jobQueue,
  ids,
  clock,
  checkinTemplate,
}: HabitsDependencies) {
  const sendHabitCheckin = makeSendHabitCheckin({
    habits,
    habitLogs,
    users,
    entitlements,
    sendProactiveMessage,
    sendGuard,
    publishNotification,
    conversations,
    ids,
    clock,
    checkinTemplate,
  })
  const jobHandlers: Record<string, JobHandler> = {
    [HABIT_CHECKIN_JOB]: async payload => {
      await sendHabitCheckin(String(payload.userId), String(payload.habitId))
    },
  }

  return {
    jobHandlers,
    enqueueHabitCheckins: makeEnqueueHabitCheckins({
      habits,
      users,
      jobQueue,
      clock,
    }),
    createHabit: makeCreateHabit({ habits, users, entitlements, ids, clock }),
    listHabits: makeListHabits({ habits, habitLogs, users, clock }),
    updateHabit: makeUpdateHabit({ habits, habitLogs, users, clock }),
    deleteHabit: makeDeleteHabit({ habits }),
    logHabit: makeLogHabit({ habits, habitLogs, users, ids, clock }),
    sendHabitCheckin,
  }
}

// The job handler and the fan-out enqueuer are wiring for the dispatcher and
// the hourly cron, not part of what the routes are handed.
export type HabitsContainer = Omit<
  ReturnType<typeof buildHabits>,
  'jobHandlers' | 'enqueueHabitCheckins'
>
