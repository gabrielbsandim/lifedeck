import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { User, asEntityId } from '@lifedeck/domain'
import { PrismaAnalyticsRepository } from '@/database/prisma-analytics-repository'
import { PrismaChannelIdentityRepository } from '@/database/prisma-channel-identity-repository'
import { PrismaEmailVerificationRepository } from '@/database/prisma-email-verification-repository'
import { PrismaHabitLogRepository } from '@/database/prisma-habit-log-repository'
import { PrismaHabitRepository } from '@/database/prisma-habit-repository'
import { PrismaMembershipRepository } from '@/database/prisma-membership-repository'
import { PrismaNotificationRepository } from '@/database/prisma-notification-repository'
import { PrismaNudgeLogRepository } from '@/database/prisma-nudge-log-repository'
import { PrismaShareLinkRepository } from '@/database/prisma-share-link-repository'
import { PrismaUsageEventRepository } from '@/database/prisma-usage-event-repository'
import { PrismaUserRepository } from '@/database/prisma-user-repository'
import { PrismaHealthProbe } from '@/database/prisma-health-probe'
import { PrismaSessionRevocationStore } from '@/database/prisma-session-revocation-store'
import { toDomainChannelIdentity } from '@/database/channel-identity-record'
import { toDomainEmailVerification } from '@/database/email-verification-record'
import { toDomainHabitLog } from '@/database/habit-log-record'
import { toDomainHabit } from '@/database/habit-record'
import { toDomainMember } from '@/database/member-record'
import { toDomainNotification } from '@/database/notification-record'
import { toDomainShareLink } from '@/database/share-link-record'
import { toDomainUsageEvent } from '@/database/usage-event-record'

const prisma = new PrismaClient()

const id = (suffix: string) =>
  asEntityId(`4a000000-0000-4000-8000-${suffix.padStart(12, '0')}`)
const OWNER = id('a1')
const GUEST = id('a2')
const STANDALONE = id('b1')
const NOW = new Date('2026-03-02T12:00:00.000Z')
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

beforeAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [OWNER, GUEST] } } })
  const users = new PrismaUserRepository(prisma)
  for (const [userId, displayName] of [
    [OWNER, 'Owner'],
    [GUEST, 'Guest'],
  ] as const) {
    await users.save(
      User.createGuest({
        id: userId,
        displayName,
        locale: 'en',
        createdAt: NOW,
      }),
    )
  }
  await prisma.list.create({
    data: { id: STANDALONE, ownerId: OWNER, title: 'Groceries' },
  })
})

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [OWNER, GUEST] } } })
  await prisma.$disconnect()
})

describe('PrismaAnalyticsRepository', () => {
  const analytics = new PrismaAnalyticsRepository(prisma)

  beforeAll(async () => {
    const days = [
      ['c1', '2026-03-02', ['completed', 'pending', 'completed']],
      ['c2', '2026-03-03', ['pending']],
      ['c3', '2026-03-04', ['completed']],
    ] as const
    for (const [suffix, date, statuses] of days) {
      await prisma.list.create({
        data: {
          id: id(suffix),
          ownerId: OWNER,
          title: date,
          type: 'daily',
          referenceDate: new Date(`${date}T00:00:00.000Z`),
          tasks: {
            create: statuses.map(status => ({ title: 'Task', status })),
          },
        },
      })
    }
    await prisma.task.create({
      data: { listId: STANDALONE, title: 'Milk', status: 'completed' },
    })
  })

  it('counts daily tasks per day, leaving out the day the range ends on', async () => {
    const days = await analytics.completionsByDay(
      OWNER,
      new Date('2026-03-02T00:00:00.000Z'),
      new Date('2026-03-04T00:00:00.000Z'),
      'UTC',
    )

    expect(days).toEqual([
      { date: '2026-03-02', total: 3, completed: 2 },
      { date: '2026-03-03', total: 1, completed: 0 },
    ])
  })

  it('totals every list of the owner and reads zero for a user with none', async () => {
    expect(await analytics.totals(OWNER)).toEqual({ total: 6, completed: 4 })
    expect(await analytics.totals(GUEST)).toEqual({ total: 0, completed: 0 })
  })
})

describe('PrismaMembershipRepository', () => {
  const members = new PrismaMembershipRepository(prisma)
  const member = (role: 'editor' | 'viewer') =>
    toDomainMember({
      id: id('d1'),
      listId: STANDALONE,
      userId: GUEST,
      role,
      addedAt: NOW,
    })

  it('saves, changes the role, lists both ways and deletes', async () => {
    await members.save(member('viewer'))
    await members.save(member('editor'))

    const found = await members.findByListAndUser(STANDALONE, GUEST)
    expect(found?.role).toBe('editor')
    expect(await members.listByList(STANDALONE)).toHaveLength(1)
    expect((await members.listByUser(GUEST)).map(each => each.id)).toEqual([
      id('d1'),
    ])
    expect(await members.findByListAndUser(STANDALONE, OWNER)).toBeNull()

    await members.delete(id('d1'))
    expect(await members.listByList(STANDALONE)).toEqual([])
  })
})

describe('PrismaShareLinkRepository', () => {
  const links = new PrismaShareLinkRepository(prisma)
  const link = (suffix: string, createdAt: Date, expiresAt: Date | null) =>
    toDomainShareLink({
      id: id(suffix),
      listId: STANDALONE,
      token: `share-token-${suffix}`,
      role: 'viewer',
      expiresAt,
      createdAt,
    })

  it('finds a link by id and by token, newest first, and deletes it', async () => {
    await links.save(link('e1', NOW, null))
    await links.save(link('e2', later(1), null))
    await links.save(link('e1', NOW, later(60)))

    expect((await links.findById(id('e1')))?.toJSON().expiresAt).toEqual(
      later(60),
    )
    expect((await links.findByToken('share-token-e2'))?.id).toBe(id('e2'))
    expect(await links.findByToken('share-token-missing')).toBeNull()
    expect((await links.listByList(STANDALONE)).map(each => each.id)).toEqual([
      id('e2'),
      id('e1'),
    ])

    await links.delete(id('e2'))
    expect(await links.findById(id('e2'))).toBeNull()
  })
})

describe('PrismaHabitRepository and PrismaHabitLogRepository', () => {
  const habits = new PrismaHabitRepository(prisma)
  const logs = new PrismaHabitLogRepository(prisma)
  const habit = (
    suffix: string,
    createdAt: Date,
    checkinHour: number | null,
    active = true,
  ) =>
    toDomainHabit({
      id: id(suffix),
      ownerId: OWNER,
      title: `Habit ${suffix}`,
      cadence: { kind: 'weekdays', weekdays: [1, 3, 5] },
      checkinHour,
      active,
      createdAt,
    })
  const log = (suffix: string, habitSuffix: string, date: string) =>
    toDomainHabitLog({
      id: id(suffix),
      habitId: id(habitSuffix),
      date,
      createdAt: NOW,
    })

  beforeAll(async () => {
    await habits.save(habit('f2', later(1), null))
    await habits.save(habit('f1', NOW, 8))
    await habits.save(habit('f3', later(2), 20, false))
  })

  it('keeps the cadence and lists the habits of an owner oldest first', async () => {
    const found = await habits.findById(id('f1'))

    expect(found?.cadence).toEqual({ kind: 'weekdays', weekdays: [1, 3, 5] })
    expect((await habits.listByOwner(OWNER)).map(each => each.id)).toEqual([
      id('f1'),
      id('f2'),
      id('f3'),
    ])
    expect(await habits.countByOwner(OWNER)).toBe(3)
    expect(await habits.countByOwner(GUEST)).toBe(0)
  })

  it('offers for a check-in only an active habit that has an hour', async () => {
    const mine = (await habits.listActiveWithCheckin())
      .filter(each => each.ownerId === OWNER)
      .map(each => each.id)

    expect(mine).toEqual([id('f1')])
  })

  it('treats a second log for the same day as the first one', async () => {
    await logs.save(log('f5', 'f1', '2026-03-02'))
    await logs.save(log('f6', 'f1', '2026-03-02'))

    const found = await logs.findByHabitAndDate(id('f1'), '2026-03-02')
    expect(found?.id).toBe(id('f5'))
  })

  it('lists logs of the given habits from a date on and deletes one day', async () => {
    await logs.save(log('f7', 'f1', '2026-03-01'))
    await logs.save(log('f8', 'f2', '2026-03-03'))

    const since = await logs.listByHabitsSince(
      [id('f1'), id('f2')],
      '2026-03-02',
    )
    expect(since.map(each => each.date).sort()).toEqual([
      '2026-03-02',
      '2026-03-03',
    ])

    await logs.deleteByHabitAndDate(id('f1'), '2026-03-02')
    expect(await logs.findByHabitAndDate(id('f1'), '2026-03-02')).toBeNull()
  })

  it('drops the logs with the habit', async () => {
    await habits.delete(id('f2'))

    expect(await habits.findById(id('f2'))).toBeNull()
    expect(await prisma.habitLog.count({ where: { habitId: id('f2') } })).toBe(
      0,
    )
  })
})

describe('PrismaNotificationRepository', () => {
  const notifications = new PrismaNotificationRepository(prisma)
  const reminder = (suffix: string, createdAt: Date, readAt: Date | null) =>
    toDomainNotification({
      id: id(suffix),
      userId: OWNER,
      type: 'event-reminder',
      data: {
        eventId: 'event-1',
        minutesBefore: '30',
        startsAt: '2026-03-02T15:00:00.000Z',
      },
      readAt,
      createdAt,
    })

  it('lists newest first up to the limit and counts the unread', async () => {
    await notifications.save(reminder('91', NOW, null))
    await notifications.save(reminder('92', later(1), null))
    await notifications.save(reminder('93', later(2), later(3)))

    const page = await notifications.listByUser(OWNER, 2)
    expect(page.map(each => each.id)).toEqual([id('93'), id('92')])
    expect((await notifications.findById(id('91')))?.toJSON().data).toEqual({
      eventId: 'event-1',
      minutesBefore: '30',
      startsAt: '2026-03-02T15:00:00.000Z',
    })
    expect(await notifications.countUnread(OWNER)).toBe(2)
  })

  it('knows a reminder by event, lead time and start together', async () => {
    const has = (eventId: string, minutes: string, startsAt: string) =>
      notifications.hasReminder(OWNER, eventId, minutes, startsAt)
    const START = '2026-03-02T15:00:00.000Z'

    expect(await has('event-1', '30', START)).toBe(true)
    expect(await has('event-1', '10', START)).toBe(false)
    expect(await has('event-2', '30', START)).toBe(false)
    expect(await has('event-1', '30', '2026-03-09T15:00:00.000Z')).toBe(false)
    expect(await notifications.hasReminder(GUEST, 'event-1', '30', START)).toBe(
      false,
    )
  })

  it('marks every unread notification read and leaves the others', async () => {
    await notifications.markAllRead(OWNER, later(10))

    expect(await notifications.countUnread(OWNER)).toBe(0)
    expect((await notifications.findById(id('93')))?.toJSON().readAt).toEqual(
      later(3),
    )
  })
})

describe('PrismaNudgeLogRepository', () => {
  const nudges = new PrismaNudgeLogRepository(prisma)

  it('remembers the days a nudge went out and the last day per key', async () => {
    const entry = (suffix: string, key: string, date: string) => ({
      id: id(suffix),
      userId: OWNER,
      key,
      date,
      createdAt: NOW,
    })
    await nudges.record(entry('81', 'overdue', '2026-03-01'))
    await nudges.record(entry('82', 'overdue', '2026-03-02'))
    await nudges.record(entry('83', 'streak', '2026-02-27'))

    expect(await nudges.hasSentOn(OWNER, '2026-03-02')).toBe(true)
    expect(await nudges.hasSentOn(OWNER, '2026-03-03')).toBe(false)
    expect(await nudges.lastSentDate(OWNER, 'overdue')).toBe('2026-03-02')
    expect(await nudges.lastSentDate(OWNER, 'streak')).toBe('2026-02-27')
    expect(await nudges.lastSentDate(OWNER, 'other')).toBeNull()
    expect(await nudges.listByUser(OWNER, 10)).toHaveLength(3)
    expect(await nudges.listByUser(OWNER, 2)).toHaveLength(2)
    expect(await nudges.listByUser(id('ff'), 10)).toEqual([])
  })
})

describe('PrismaUsageEventRepository', () => {
  const ledger = new PrismaUsageEventRepository(prisma)
  const event = (suffix: string, credits: number, createdAt: Date) =>
    toDomainUsageEvent({
      id: id(suffix),
      userId: OWNER,
      operation: 'assistantText',
      credits,
      createdAt,
    })

  it('writes one ledger row per event', async () => {
    await ledger.record(event('71', 2, NOW))

    const row = await prisma.usageEvent.findUnique({ where: { id: id('71') } })
    expect(row).toMatchObject({ operation: 'assistantText', credits: 2 })
  })

  it('reads a user back newest first, up to the limit', async () => {
    await ledger.record(event('72', 3, later(1)))

    const events = await ledger.listByUser(OWNER, 10)
    expect(events.map(each => each.credits)).toEqual([3, 2])
    expect(await ledger.listByUser(OWNER, 1)).toHaveLength(1)
    expect(await ledger.listByUser(id('ff'), 10)).toEqual([])
  })
})

describe('PrismaEmailVerificationRepository', () => {
  const verifications = new PrismaEmailVerificationRepository(prisma)
  const verification = (suffix: string, codeHash: string, failed: number) =>
    toDomainEmailVerification({
      id: id(suffix),
      userId: OWNER,
      codeHash,
      expiresAt: later(15),
      createdAt: NOW,
      failedAttempts: failed,
    })

  it('keeps one pending verification per user, the latest', async () => {
    await verifications.save(verification('61', 'hash-1', 2))
    await verifications.save(verification('62', 'hash-2', 0))

    const found = await verifications.findByUserId(OWNER)
    expect(found?.id).toBe(id('62'))
    expect(
      await prisma.emailVerification.count({ where: { userId: OWNER } }),
    ).toBe(1)

    await verifications.deleteByUserId(OWNER)
    await verifications.deleteByUserId(OWNER)
    expect(await verifications.findByUserId(OWNER)).toBeNull()
  })
})

describe('PrismaChannelIdentityRepository', () => {
  const identities = new PrismaChannelIdentityRepository(prisma)
  const identity = (verified: boolean) =>
    toDomainChannelIdentity({
      id: id('51'),
      userId: OWNER,
      channel: 'whatsapp',
      address: verified ? '+5511999990051' : null,
      targetAddress: '+5511999990051',
      pairingCode: verified ? null : '482913',
      pairingExpiresAt: verified ? null : later(10),
      verifiedAt: verified ? later(1) : null,
      createdAt: NOW,
      updatedAt: verified ? later(1) : NOW,
    })

  it('finds a pending identity by its code and, once paired, by its address', async () => {
    await identities.save(identity(false))

    const pending = await identities.findPendingByCode('whatsapp', '482913')
    expect(pending?.id).toBe(id('51'))
    expect(
      await identities.findByAddress('whatsapp', '+5511999990051'),
    ).toBeNull()

    await identities.save(identity(true))

    expect(await identities.findPendingByCode('whatsapp', '482913')).toBeNull()
    const paired = await identities.findByAddress('whatsapp', '+5511999990051')
    expect(paired?.id).toBe(id('51'))
    expect((await identities.findByUser(OWNER, 'whatsapp'))?.id).toBe(id('51'))
    expect(await identities.findByUser(GUEST, 'whatsapp')).toBeNull()
  })
})

describe('PrismaSessionRevocationStore', () => {
  const revocations = new PrismaSessionRevocationStore(prisma)

  it('has no cut-off until every session of a user is revoked', async () => {
    expect(await revocations.validFrom(GUEST)).toBeNull()

    await revocations.revokeAll(GUEST, later(5))

    expect(await revocations.validFrom(GUEST)).toEqual(later(5))
    expect(await revocations.validFrom(OWNER)).toBeNull()
    expect(await revocations.validFrom(id('ff'))).toBeNull()
  })
})

describe('PrismaHealthProbe', () => {
  it('reports the database it can query as healthy', async () => {
    const probe = new PrismaHealthProbe(prisma)

    expect(probe.name).toBe('database')
    expect(await probe.check()).toEqual({ healthy: true })
  })
})
