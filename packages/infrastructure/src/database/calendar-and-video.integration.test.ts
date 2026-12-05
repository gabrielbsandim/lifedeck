import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { User, VideoConnection, asEntityId } from '@lifedeck/domain'
import { createTokenCipher } from '@/crypto/token-cipher'
import { PrismaCalendarConnectionRepository } from '@/database/prisma-calendar-connection-repository'
import { PrismaCalendarEventRepository } from '@/database/prisma-calendar-event-repository'
import { PrismaUserRepository } from '@/database/prisma-user-repository'
import { PrismaVideoConnectionRepository } from '@/database/prisma-video-connection-repository'
import {
  toDomainCalendarConnection,
  type CalendarConnectionRecord,
} from '@/database/calendar-connection-record'
import {
  toDomainCalendarEvent,
  type CalendarEventRecord,
} from '@/database/calendar-event-record'

const prisma = new PrismaClient()
const cipher = createTokenCipher({ key: 'integration-key', required: true })
const rotated = createTokenCipher({ key: 'another-key', required: true })

const id = (suffix: string) =>
  asEntityId(`4c000000-0000-4000-8000-${suffix.padStart(12, '0')}`)
const OWNER = id('a1')
const OTHER = id('a2')
const NOW = new Date('2026-05-04T12:00:00.000Z')
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000)

beforeAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [OWNER, OTHER] } } })
  const users = new PrismaUserRepository(prisma)
  for (const userId of [OWNER, OTHER]) {
    await users.save(
      User.createGuest({
        id: userId,
        displayName: 'Calendar',
        locale: 'en',
        createdAt: NOW,
      }),
    )
  }
})

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [OWNER, OTHER] } } })
  await prisma.$disconnect()
})

describe('PrismaCalendarConnectionRepository', () => {
  const connections = new PrismaCalendarConnectionRepository(prisma, cipher)
  const connection = (
    suffix: string,
    overrides: Partial<CalendarConnectionRecord> = {},
  ) =>
    toDomainCalendarConnection({
      id: id(suffix),
      ownerId: OWNER,
      provider: 'google',
      accountEmail: `${suffix}@calendar.test`,
      isDefault: false,
      accessToken: `access-${suffix}`,
      refreshToken: `refresh-${suffix}`,
      tokenExpiresAt: at(1),
      calendarId: 'primary',
      syncToken: null,
      channelId: null,
      resourceId: null,
      channelExpiresAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    })

  beforeAll(async () => {
    await connections.save(connection('b1'))
    await connections.save(
      connection('b2', { createdAt: at(1), refreshToken: null }),
    )
  })

  it('stores both tokens sealed and reads them back in the clear', async () => {
    const row = await prisma.calendarConnection.findUniqueOrThrow({
      where: { id: id('b1') },
    })
    expect(row.accessToken).toMatch(/^enc:v1:/)
    expect(row.refreshToken).toMatch(/^enc:v1:/)

    const found = await connections.findById(id('b1'))
    expect(found?.toJSON()).toMatchObject({
      accessToken: 'access-b1',
      refreshToken: 'refresh-b1',
    })
    expect((await connections.findById(id('b2')))?.toJSON().refreshToken).toBe(
      null,
    )
  })

  it('falls back to the oldest connection until one is marked default', async () => {
    expect((await connections.findDefaultByOwner(OWNER))?.id).toBe(id('b1'))

    await connections.save(
      connection('b2', { createdAt: at(1), isDefault: true }),
    )

    expect((await connections.findDefaultByOwner(OWNER))?.id).toBe(id('b2'))
    expect(await connections.findDefaultByOwner(OTHER)).toBeNull()
  })

  it('finds a connection by the watch channel it opened', async () => {
    await connections.save(
      connection('b1', { channelId: 'channel-4c', resourceId: 'resource-4c' }),
    )

    expect((await connections.findByChannelId('channel-4c'))?.id).toBe(id('b1'))
    expect(await connections.findByChannelId('channel-none')).toBeNull()
  })

  it('skips a row whose token no longer decrypts instead of failing the list', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await new PrismaCalendarConnectionRepository(prisma, rotated).save(
      connection('b3', { createdAt: at(2) }),
    )

    const mine = await connections.listByOwner(OWNER)
    const everyone = await connections.listAll()

    expect(mine.map(each => each.id)).toEqual([id('b1'), id('b2')])
    expect(everyone.map(each => each.id)).not.toContain(id('b3'))
    expect(everyone.map(each => each.id)).toContain(id('b1'))
    expect(await connections.findById(id('b3'))).toBeNull()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('deletes a connection and tolerates deleting it again', async () => {
    await connections.delete(id('b3'))
    await connections.delete(id('b3'))

    expect(
      await prisma.calendarConnection.count({ where: { id: id('b3') } }),
    ).toBe(0)
  })
})

describe('PrismaCalendarEventRepository', () => {
  const events = new PrismaCalendarEventRepository(prisma)
  const event = (
    suffix: string,
    overrides: Partial<CalendarEventRecord> = {},
  ) =>
    toDomainCalendarEvent({
      id: id(suffix),
      ownerId: OWNER,
      title: `Event ${suffix}`,
      description: null,
      location: null,
      startsAt: at(24),
      endsAt: at(25),
      allDay: false,
      reminders: [30],
      recurrence: null,
      recurrenceMasterExternalId: null,
      originalStartsAt: null,
      cancelled: false,
      busy: true,
      conferenceRequested: false,
      conferenceUrl: null,
      source: 'google',
      connectionId: id('b1'),
      externalId: `ext-${suffix}`,
      etag: null,
      syncedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    })
  const weekly = {
    freq: 'weekly' as const,
    interval: 1,
    byWeekday: [1],
    startDate: '2026-05-04',
  }
  const ids = (found: { id: string }[]) => found.map(each => each.id)

  beforeAll(async () => {
    await events.save(event('c1'))
    await events.save(event('c2', { startsAt: at(48), endsAt: at(49) }))
    await events.save(
      event('c3', { recurrence: weekly, externalId: 'master-1' }),
    )
    await events.save(
      event('c4', {
        recurrenceMasterExternalId: 'master-1',
        originalStartsAt: at(192),
        startsAt: at(194),
        endsAt: at(195),
      }),
    )
    await events.save(
      event('c5', { source: 'local', connectionId: null, externalId: null }),
    )
  })

  it('round-trips an event and replaces its reminders on update', async () => {
    await events.save(event('c1', { reminders: [10, 60], title: 'Renamed' }))

    const found = await events.findById(id('c1'))
    expect(found?.toJSON()).toMatchObject({
      title: 'Renamed',
      reminders: [10, 60],
      recurrence: null,
    })
    expect((await events.findById(id('c3')))?.toJSON().recurrence).toEqual(
      weekly,
    )
  })

  it('finds by external id, narrowed to a connection when one is given', async () => {
    expect((await events.findByExternalId(OWNER, 'ext-c1'))?.id).toBe(id('c1'))
    expect((await events.findByExternalId(OWNER, 'ext-c1', id('b1')))?.id).toBe(
      id('c1'),
    )
    expect(await events.findByExternalId(OWNER, 'ext-c1', id('b2'))).toBeNull()
    expect(await events.findByExternalId(OTHER, 'ext-c1')).toBeNull()
  })

  it('lists plain events that overlap the range, never a master or an override', async () => {
    const day = await events.listByOwnerInRange(OWNER, at(24.5), at(30))
    const month = await events.listByOwnerInRange(OWNER, at(0), at(720))

    expect(ids(day).sort()).toEqual([id('c1'), id('c5')])
    expect(ids(month)).toEqual(
      expect.arrayContaining([id('c1'), id('c2'), id('c5')]),
    )
    expect(ids(month)).not.toContain(id('c3'))
    expect(ids(month)).not.toContain(id('c4'))
  })

  it('lists the recurring masters and the overrides that belong to them', async () => {
    expect(ids(await events.listRecurringMasters(OWNER))).toEqual([id('c3')])
    expect(
      ids(await events.listOverridesByMasterExternalIds(OWNER, ['master-1'])),
    ).toEqual([id('c4')])
    expect(await events.listOverridesByMasterExternalIds(OWNER, [])).toEqual([])

    const override = await events.findOverrideByOriginalStart(
      OWNER,
      'master-1',
      at(192),
    )
    expect(override?.id).toBe(id('c4'))
    expect(
      await events.findOverrideByOriginalStart(OWNER, 'master-1', at(193)),
    ).toBeNull()
    expect(await events.listByOwner(OWNER)).toHaveLength(5)
  })

  it('deletes one event, the overrides of a master, and everything of a connection', async () => {
    await events.delete(id('c2'))
    expect(await events.findById(id('c2'))).toBeNull()

    await events.deleteOverridesByMasterExternalId(OWNER, 'master-1')
    expect(await events.findById(id('c4'))).toBeNull()
    expect(await events.findById(id('c3'))).not.toBeNull()

    await events.deleteByConnection(OWNER, id('b1'))
    expect(ids(await events.listByOwner(OWNER))).toEqual([id('c5')])
  })
})

describe('PrismaVideoConnectionRepository', () => {
  const videos = new PrismaVideoConnectionRepository(prisma, cipher)
  const video = (accessToken: string) =>
    VideoConnection.restore({
      id: id('d1'),
      ownerId: OWNER,
      provider: 'zoom',
      externalAccountId: 'zoom-account-4c',
      accountEmail: 'host@video.test',
      accessToken,
      refreshToken: 'video-refresh',
      tokenExpiresAt: at(1),
      createdAt: NOW,
      updatedAt: NOW,
    })

  it('stores the tokens sealed and finds the connection by owner and by account', async () => {
    await videos.save(video('video-access-1'))
    await videos.save(video('video-access-2'))

    const row = await prisma.videoConnection.findUniqueOrThrow({
      where: { id: id('d1') },
    })
    expect(row.accessToken).toMatch(/^enc:v1:/)
    expect(row.refreshToken).not.toContain('video-refresh')

    const found = await videos.findByOwner(OWNER, 'zoom')
    expect(found?.toJSON()).toMatchObject({
      accessToken: 'video-access-2',
      refreshToken: 'video-refresh',
    })
    expect(
      (await videos.findByExternalAccount('zoom', 'zoom-account-4c'))?.id,
    ).toBe(id('d1'))
    expect(await videos.findByOwner(OWNER, 'teams')).toBeNull()
    expect(await videos.findByOwner(OTHER, 'zoom')).toBeNull()
  })

  it('reads a row another key sealed as absent, so the host reconnects', async () => {
    const stale = new PrismaVideoConnectionRepository(prisma, rotated)

    expect(await stale.findByOwner(OWNER, 'zoom')).toBeNull()
    expect(await stale.listByOwner(OWNER)).toEqual([])
    expect(await videos.listByOwner(OWNER)).toHaveLength(1)
  })

  it('deletes the connection', async () => {
    await videos.delete(id('d1'))

    expect(await videos.findByOwner(OWNER, 'zoom')).toBeNull()
  })
})
