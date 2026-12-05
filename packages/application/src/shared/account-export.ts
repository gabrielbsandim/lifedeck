import type { EntityId } from '@lifedeck/domain'
import type { CalendarConnectionView } from '@/dtos/calendar-connection-dto'
import { toCalendarConnectionView } from '@/mappers/calendar-connection-mapper'
import type { AuditTrail } from '@/ports/audit-log'
import type { CalendarConnectionRepository } from '@/ports/calendar-connection-repository'
import type {
  ConversationStore,
  ConversationTurn,
} from '@/ports/conversation-store'
import type { FeatureTrialRepository } from '@/ports/feature-trial-repository'
import type { HabitLogRepository } from '@/ports/habit-log-repository'
import type { HabitRepository } from '@/ports/habit-repository'
import type { MembershipRepository } from '@/ports/membership-repository'
import type { NudgeLogRepository } from '@/ports/nudge-log-repository'
import type { PushDeviceRepository } from '@/ports/push-device-repository'
import type { UsageEventLedger } from '@/ports/usage-event-ledger'
import type { VideoConnectionRepository } from '@/ports/video-connection-repository'

const ALL_SINCE = '1970-01-01'
const AUDIT_EXPORT_LIMIT = 1000
const LEDGER_EXPORT_LIMIT = 1000

// What the account holds beyond lists and the calendar. A connection or a
// device is described, never handed over: no token leaves in an export.
export type AccountDataExport = {
  habits: Array<{
    id: string
    title: string
    cadence: unknown
    checkinHour: number | null
    active: boolean
    createdAt: string
    doneDates: string[]
  }>
  memberships: Array<{ listId: string; role: string; addedAt: string }>
  calendarConnections: CalendarConnectionView[]
  videoConnections: Array<{
    provider: string
    accountEmail: string | null
    connectedAt: string
  }>
  pushDevices: Array<{
    platform: string
    createdAt: string
    lastSeenAt: string
  }>
  assistantConversation: Array<Pick<ConversationTurn, 'role' | 'content'>>
  featureTrials: Array<{
    entitlement: string
    startedAt: string
    endsAt: string
  }>
  auditEvents: Array<{
    action: string
    occurredAt: string
    metadata: Record<string, string> | null
  }>
  aiUsage: Array<{ operation: string; credits: number; occurredAt: string }>
  nudges: Array<{ key: string; date: string; sentAt: string }>
}

export type AccountExportDeps = {
  habits: Pick<HabitRepository, 'listByOwner'>
  habitLogs: Pick<HabitLogRepository, 'listByHabitsSince'>
  memberships: Pick<MembershipRepository, 'listByUser'>
  calendarConnections: Pick<CalendarConnectionRepository, 'listByOwner'>
  videoConnections: Pick<VideoConnectionRepository, 'listByOwner'>
  pushDevices: Pick<PushDeviceRepository, 'listByUser'>
  conversations: Pick<ConversationStore, 'load'>
  featureTrials: Pick<FeatureTrialRepository, 'listByUser'>
  auditTrail: AuditTrail
  usageEvents: Pick<UsageEventLedger, 'listByUser'>
  nudgeLogs: Pick<NudgeLogRepository, 'listByUser'>
}

async function exportHabits(
  deps: Pick<AccountExportDeps, 'habits' | 'habitLogs'>,
  owner: EntityId,
): Promise<AccountDataExport['habits']> {
  const habits = await deps.habits.listByOwner(owner)
  const logs = await deps.habitLogs.listByHabitsSince(
    habits.map(habit => habit.id),
    ALL_SINCE,
  )
  return habits.map(habit => {
    const props = habit.toJSON()
    return {
      id: props.id,
      title: props.title,
      cadence: props.cadence,
      checkinHour: props.checkinHour,
      active: props.active,
      createdAt: props.createdAt.toISOString(),
      doneDates: logs
        .filter(log => log.habitId === habit.id)
        .map(log => log.date)
        .sort(),
    }
  })
}

export async function exportAccountData(
  deps: AccountExportDeps,
  owner: EntityId,
): Promise<AccountDataExport> {
  const [
    habits,
    memberships,
    calendars,
    videos,
    devices,
    turns,
    trials,
    events,
    usage,
    nudges,
  ] = await Promise.all([
    exportHabits(deps, owner),
    deps.memberships.listByUser(owner),
    deps.calendarConnections.listByOwner(owner),
    deps.videoConnections.listByOwner(owner),
    deps.pushDevices.listByUser(owner),
    deps.conversations.load(owner),
    deps.featureTrials.listByUser(owner),
    deps.auditTrail.listByUser(owner, AUDIT_EXPORT_LIMIT),
    deps.usageEvents.listByUser(owner, LEDGER_EXPORT_LIMIT),
    deps.nudgeLogs.listByUser(owner, LEDGER_EXPORT_LIMIT),
  ])
  return {
    habits,
    memberships: memberships.map(member => {
      const { listId, role, addedAt } = member.toJSON()
      return { listId, role, addedAt: addedAt.toISOString() }
    }),
    calendarConnections: calendars.map(toCalendarConnectionView),
    videoConnections: videos.map(connection => ({
      provider: connection.provider,
      accountEmail: connection.accountEmail,
      connectedAt: connection.toJSON().createdAt.toISOString(),
    })),
    pushDevices: devices.map(device => {
      const { platform, createdAt, lastSeenAt } = device.toJSON()
      return {
        platform,
        createdAt: createdAt.toISOString(),
        lastSeenAt: lastSeenAt.toISOString(),
      }
    }),
    assistantConversation: turns.map(({ role, content }) => ({
      role,
      content,
    })),
    featureTrials: trials.map(trial => ({
      entitlement: trial.entitlement,
      startedAt: trial.startedAt.toISOString(),
      endsAt: trial.endsAt.toISOString(),
    })),
    auditEvents: events.map(event => ({
      action: event.action,
      occurredAt: event.occurredAt.toISOString(),
      metadata: event.metadata ?? null,
    })),
    aiUsage: usage.map(event => {
      const { operation, credits, createdAt } = event.toJSON()
      return { operation, credits, occurredAt: createdAt.toISOString() }
    }),
    nudges: nudges.map(entry => ({
      key: entry.key,
      date: entry.date,
      sentAt: entry.createdAt.toISOString(),
    })),
  }
}
