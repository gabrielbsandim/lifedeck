import { describe, expect, it } from 'vitest'
import {
  ApiKey,
  CalendarConnection,
  CalendarEvent,
  ChannelIdentity,
  Habit,
  HabitLog,
  List,
  ListMember,
  Notification,
  PushDevice,
  Subscription,
  Subtask,
  Task,
  UsageEvent,
  User,
  VideoConnection,
  asEntityId,
} from '@lifedeck/domain'
import { makeExportUserData } from '@/use-cases/export-user-data'
import { NotFoundError } from '@/errors/use-case-error'
import { InMemoryUserRepository } from '@/testing/in-memory-user-repository'
import { InMemoryListRepository } from '@/testing/in-memory-list-repository'
import { InMemoryTaskRepository } from '@/testing/in-memory-task-repository'
import { InMemoryRecurringTaskRepository } from '@/testing/in-memory-recurring-task-repository'
import { InMemoryShareLinkRepository } from '@/testing/in-memory-share-link-repository'
import { InMemoryNotificationRepository } from '@/testing/in-memory-notification-repository'
import { InMemoryApiKeyRepository } from '@/testing/in-memory-api-key-repository'
import { InMemorySubscriptionRepository } from '@/testing/in-memory-subscription-repository'
import { InMemoryCalendarEventRepository } from '@/testing/in-memory-calendar-event-repository'
import { InMemoryChannelIdentityRepository } from '@/testing/in-memory-channel-identity-repository'
import { ID } from '@/testing/fakes'
import type { AuditEvent } from '@/ports/audit-log'
import { InMemoryCalendarConnectionRepository } from '@/testing/in-memory-calendar-connection-repository'
import { InMemoryConversationStore } from '@/fallback/in-memory-conversation-store'
import { InMemoryFeatureTrialRepository } from '@/testing/in-memory-feature-trial-repository'
import { InMemoryHabitLogRepository } from '@/testing/in-memory-habit-log-repository'
import { InMemoryHabitRepository } from '@/testing/in-memory-habit-repository'
import { InMemoryMembershipRepository } from '@/testing/in-memory-membership-repository'
import { InMemoryNudgeLogRepository } from '@/testing/in-memory-nudge-log-repository'
import { InMemoryPushDeviceRepository } from '@/testing/in-memory-push-device-repository'
import { InMemorySubtaskRepository } from '@/testing/in-memory-subtask-repository'
import { InMemoryUsageEventLedger } from '@/testing/in-memory-usage-event-ledger'
import { InMemoryVideoConnectionRepository } from '@/testing/in-memory-video-connection-repository'
import {
  InMemoryAvailabilityRepository,
  InMemoryBookingClientRepository,
  InMemoryBookingPageRepository,
  InMemoryBookingRepository,
  InMemoryBookingServiceRepository,
} from '@/testing/in-memory-booking-repositories'

const NOW = new Date('2026-06-22T10:00:00.000Z')
const HABIT = asEntityId('cccccccc-cccc-4ccc-8ccc-ccccccccccc1')
const LOG_A = asEntityId('cccccccc-cccc-4ccc-8ccc-ccccccccccc2')
const LOG_B = asEntityId('cccccccc-cccc-4ccc-8ccc-ccccccccccc3')
const MEMBERSHIP = asEntityId('cccccccc-cccc-4ccc-8ccc-ccccccccccc4')
const OTHER_LIST = asEntityId('cccccccc-cccc-4ccc-8ccc-ccccccccccc5')
const CONNECTION = asEntityId('cccccccc-cccc-4ccc-8ccc-ccccccccccc6')
const VIDEO = asEntityId('cccccccc-cccc-4ccc-8ccc-ccccccccccc7')
const DEVICE = asEntityId('cccccccc-cccc-4ccc-8ccc-ccccccccccc8')

function setup(withBooking = false) {
  const users = new InMemoryUserRepository()
  const lists = new InMemoryListRepository()
  const tasks = new InMemoryTaskRepository()
  const recurringTasks = new InMemoryRecurringTaskRepository()
  const shareLinks = new InMemoryShareLinkRepository()
  const notifications = new InMemoryNotificationRepository()
  const apiKeys = new InMemoryApiKeyRepository()
  const subscriptions = new InMemorySubscriptionRepository()
  const calendarEvents = new InMemoryCalendarEventRepository()
  const channelIdentities = new InMemoryChannelIdentityRepository()
  const subtasks = new InMemorySubtaskRepository()
  const auditEvents: AuditEvent[] = []
  const account = {
    habits: new InMemoryHabitRepository(),
    habitLogs: new InMemoryHabitLogRepository(),
    memberships: new InMemoryMembershipRepository(),
    calendarConnections: new InMemoryCalendarConnectionRepository(),
    videoConnections: new InMemoryVideoConnectionRepository(),
    pushDevices: new InMemoryPushDeviceRepository(),
    conversations: new InMemoryConversationStore(),
    featureTrials: new InMemoryFeatureTrialRepository(),
    auditTrail: { listByUser: async () => auditEvents },
    usageEvents: new InMemoryUsageEventLedger(),
    nudgeLogs: new InMemoryNudgeLogRepository(),
  }
  return {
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
    subtasks,
    account,
    auditEvents,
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
      subtasks,
      account,
      booking: withBooking
        ? {
            pages: new InMemoryBookingPageRepository(),
            services: new InMemoryBookingServiceRepository(),
            availability: new InMemoryAvailabilityRepository(),
            clients: new InMemoryBookingClientRepository(),
            bookings: new InMemoryBookingRepository(),
          }
        : undefined,
    }),
  }
}

describe('exportUserData', () => {
  it('aggregates the user data into a single export', async () => {
    const ctx = setup()
    const user = User.createGuest({
      id: ID.user,
      displayName: 'Gabriel',
      locale: 'en',
      createdAt: NOW,
    })
    await ctx.users.save(user)
    await ctx.lists.save(
      List.create({
        id: ID.list,
        ownerId: ID.user,
        title: 'Wedding',
        type: 'standalone',
        visibility: 'private',
        referenceDate: null,
        createdAt: NOW,
      }),
    )
    await ctx.tasks.save(
      Task.create({
        id: ID.task,
        listId: ID.list,
        title: 'Book venue',
        createdAt: NOW,
      }),
    )
    await ctx.notifications.save(
      Notification.create({
        id: ID.verification,
        userId: ID.user,
        type: 'task-assigned',
        data: { taskTitle: 'Book venue' },
        createdAt: NOW,
      }),
    )
    await ctx.apiKeys.save(
      ApiKey.create({
        id: ID.otherUser,
        userId: ID.user,
        name: 'CI',
        prefix: 'tk_live_ci',
        hashedSecret: 'hash',
        scopes: ['tasks:read'],
        expiresAt: null,
        createdAt: NOW,
      }),
    )

    await ctx.subscriptions.save(
      Subscription.create({
        id: ID.verification,
        userId: ID.user,
        plan: 'pro',
        status: 'active',
        provider: 'stripe',
        providerRef: 'sub_1',
        currentPeriodEnd: new Date('2026-07-22T10:00:00.000Z'),
        now: NOW,
      }),
    )
    await ctx.calendarEvents.save(
      CalendarEvent.create({
        id: ID.task,
        ownerId: ID.user,
        title: 'Dentist',
        startsAt: new Date('2026-06-25T09:00:00.000Z'),
        endsAt: new Date('2026-06-25T10:00:00.000Z'),
        reminders: [30],
        now: NOW,
      }),
    )
    const identity = ChannelIdentity.create({
      id: ID.otherUser,
      userId: ID.user,
      channel: 'whatsapp',
      targetAddress: '5511999990000',
      pairingCode: '123456',
      pairingExpiresAt: new Date('2026-06-22T10:10:00.000Z'),
      now: NOW,
    })
    identity.verify('5511999990000', NOW)
    await ctx.channelIdentities.save(identity)

    const result = await ctx.exportUserData(ID.user as string, NOW)

    expect(result.exportedAt).toBe(NOW.toISOString())
    expect(result.profile.displayName).toBe('Gabriel')
    expect(result.lists).toHaveLength(1)
    expect(result.lists[0]?.tasks[0]?.title).toBe('Book venue')
    expect(result.notifications).toHaveLength(1)
    expect(result.apiKeys[0]).not.toHaveProperty('secret')
    expect(result.subscription).toEqual({
      plan: 'pro',
      status: 'active',
      provider: 'stripe',
      currentPeriodEnd: '2026-07-22T10:00:00.000Z',
    })
    expect(result.calendarEvents[0]?.title).toBe('Dentist')
    expect(result.channels).toEqual([
      {
        channel: 'whatsapp',
        address: '+5511999990000',
        verifiedAt: NOW.toISOString(),
      },
    ])
  })

  it('returns empty v2 sections for a user without that data', async () => {
    const ctx = setup(true)
    await ctx.users.save(
      User.createGuest({
        id: ID.user,
        displayName: 'Bare',
        locale: 'en',
        createdAt: NOW,
      }),
    )
    await ctx.subscriptions.save(
      Subscription.create({
        id: ID.verification,
        userId: ID.user,
        plan: 'free',
        status: 'canceled',
        provider: 'asaas',
        providerRef: 'sub_x',
        currentPeriodEnd: null,
        now: NOW,
      }),
    )

    const result = await ctx.exportUserData(ID.user as string, NOW)

    expect(result.subscription).toEqual({
      plan: 'free',
      status: 'canceled',
      provider: 'asaas',
      currentPeriodEnd: null,
    })
    expect(result.calendarEvents).toEqual([])
    expect(result.channels).toEqual([])
    expect(result.booking).toBeNull()
  })

  it('rejects an unknown user', async () => {
    const ctx = setup()
    await expect(
      ctx.exportUserData(ID.user as string, NOW),
    ).rejects.toBeInstanceOf(NotFoundError)
  })

  it('exports habits, steps, memberships, connections and the account trail without a token', async () => {
    const ctx = setup()
    await ctx.users.save(
      User.createGuest({
        id: ID.user,
        displayName: 'Gabriel',
        locale: 'en',
        createdAt: NOW,
      }),
    )
    await ctx.lists.save(
      List.create({
        id: ID.list,
        ownerId: ID.user,
        title: 'Wedding',
        type: 'standalone',
        visibility: 'private',
        referenceDate: null,
        createdAt: NOW,
      }),
    )
    await ctx.tasks.save(
      Task.create({
        id: ID.task,
        listId: ID.list,
        title: 'Book venue',
        createdAt: NOW,
      }),
    )
    await ctx.subtasks.save(
      Subtask.create({
        id: ID.subtask,
        taskId: ID.task,
        title: 'Call the venue',
        createdAt: NOW,
      }),
    )
    const habit = Habit.create({
      id: HABIT,
      ownerId: ID.user,
      title: 'Read',
      cadence: { kind: 'daily' },
      createdAt: NOW,
    })
    await ctx.account.habits.save(habit)
    for (const [id, date] of [
      [LOG_B, '2026-06-21'],
      [LOG_A, '2026-06-20'],
    ] as const) {
      await ctx.account.habitLogs.save(
        HabitLog.create({ id, habitId: HABIT, date, createdAt: NOW }),
      )
    }
    await ctx.account.memberships.save(
      ListMember.create({
        id: MEMBERSHIP,
        listId: OTHER_LIST,
        userId: ID.user,
        role: 'editor',
        addedAt: NOW,
      }),
    )
    await ctx.account.calendarConnections.save(
      CalendarConnection.create({
        id: CONNECTION,
        ownerId: ID.user,
        provider: 'google',
        accessToken: 'calendar-access-secret',
        refreshToken: 'calendar-refresh-secret',
        tokenExpiresAt: NOW,
        now: NOW,
      }),
    )
    await ctx.account.videoConnections.save(
      VideoConnection.create({
        id: VIDEO,
        ownerId: ID.user,
        provider: 'zoom',
        externalAccountId: 'zoom-account',
        accountEmail: 'gab@example.com',
        accessToken: 'video-access-secret',
        refreshToken: 'video-refresh-secret',
        tokenExpiresAt: NOW,
        now: NOW,
      }),
    )
    await ctx.account.pushDevices.save(
      PushDevice.create({
        id: DEVICE,
        userId: ID.user,
        token: 'push-token-secret',
        platform: 'android',
        createdAt: NOW,
      }),
    )
    await ctx.account.conversations.append(ID.user, [
      {
        role: 'user',
        content: 'add milk',
        actions: [{ tool: 'createTask', id: 'task-1', title: 'Milk' }],
      },
    ])
    await ctx.account.featureTrials.start(ID.user, {
      entitlement: 'booking',
      startedAt: NOW,
      endsAt: NOW,
    })
    ctx.auditEvents.push({
      id: 'event-1',
      action: 'auth.signed_in',
      userId: ID.user,
      metadata: { method: 'email' },
      requestId: 'req-1',
      occurredAt: NOW,
    })
    ctx.auditEvents.push({
      id: 'event-2',
      action: 'account.data_exported',
      userId: ID.user,
      occurredAt: NOW,
    })
    const usage = (id: string, userId: string, credits: number) =>
      UsageEvent.create({
        id: asEntityId(id),
        userId: asEntityId(userId),
        operation: 'assistantText',
        credits,
        now: NOW,
      })
    await ctx.account.usageEvents.record(
      usage('c3e0f4a6-7d8f-4e90-8b12-3c4d5e6f7001', ID.user, 1),
    )
    await ctx.account.usageEvents.record(
      usage('c3e0f4a6-7d8f-4e90-8b12-3c4d5e6f7002', ID.user, 2),
    )
    await ctx.account.usageEvents.record(
      usage('c3e0f4a6-7d8f-4e90-8b12-3c4d5e6f7003', ID.otherUser, 9),
    )
    const nudge = (id: string, userId: string, date: string) => ({
      id: asEntityId(id),
      userId: asEntityId(userId),
      key: 'overdue',
      date,
      createdAt: NOW,
    })
    await ctx.account.nudgeLogs.record(
      nudge('c3e0f4a6-7d8f-4e90-8b12-3c4d5e6f7004', ID.user, '2026-06-21'),
    )
    await ctx.account.nudgeLogs.record(
      nudge('c3e0f4a6-7d8f-4e90-8b12-3c4d5e6f7005', ID.user, '2026-06-22'),
    )
    await ctx.account.nudgeLogs.record(
      nudge('c3e0f4a6-7d8f-4e90-8b12-3c4d5e6f7006', ID.otherUser, '2026-06-22'),
    )

    const result = await ctx.exportUserData(ID.user, NOW)
    const at = NOW.toISOString()

    expect(result.lists[0]?.tasks[0]?.steps).toMatchObject([
      { id: ID.subtask, title: 'Call the venue' },
    ])
    expect(result.habits).toEqual([
      {
        id: HABIT,
        title: 'Read',
        cadence: { kind: 'daily' },
        checkinHour: null,
        active: true,
        createdAt: at,
        doneDates: ['2026-06-20', '2026-06-21'],
      },
    ])
    expect(result.memberships).toEqual([
      { listId: OTHER_LIST, role: 'editor', addedAt: at },
    ])
    expect(result.calendarConnections).toMatchObject([
      { provider: 'google', connectedAt: at },
    ])
    expect(result.videoConnections).toEqual([
      { provider: 'zoom', accountEmail: 'gab@example.com', connectedAt: at },
    ])
    expect(result.pushDevices).toEqual([
      { platform: 'android', createdAt: at, lastSeenAt: at },
    ])
    expect(result.assistantConversation).toEqual([
      { role: 'user', content: 'add milk' },
    ])
    expect(result.featureTrials).toEqual([
      { entitlement: 'booking', startedAt: at, endsAt: at },
    ])
    expect(result.auditEvents).toEqual([
      {
        action: 'auth.signed_in',
        occurredAt: at,
        metadata: { method: 'email' },
      },
      { action: 'account.data_exported', occurredAt: at, metadata: null },
    ])
    expect(result.aiUsage).toEqual([
      { operation: 'assistantText', credits: 2, occurredAt: at },
      { operation: 'assistantText', credits: 1, occurredAt: at },
    ])
    expect(result.nudges).toEqual([
      { key: 'overdue', date: '2026-06-22', sentAt: at },
      { key: 'overdue', date: '2026-06-21', sentAt: at },
    ])
    expect(JSON.stringify(result)).not.toMatch(/secret|req-1/)
  })
})
