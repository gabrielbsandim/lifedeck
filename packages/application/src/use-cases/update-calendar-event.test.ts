import { describe, expect, it, vi } from 'vitest'
import { CalendarEvent, User, asEntityId } from '@lifedeck/domain'
import { NotFoundError } from '@/errors/use-case-error'
import { InMemoryCalendarEventRepository } from '@/testing/in-memory-calendar-event-repository'
import { makeUpdateCalendarEvent } from '@/use-cases/update-calendar-event'

const NOW = new Date('2026-06-24T10:00:00.000Z')
const LATER = new Date('2026-06-24T12:00:00.000Z')
const OWNER_ID = 'bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb'
const OTHER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const noUser = { findById: async () => null }

async function setup() {
  const calendarEvents = new InMemoryCalendarEventRepository()
  await calendarEvents.save(
    CalendarEvent.create({
      id: asEntityId(ID),
      ownerId: asEntityId(OWNER_ID),
      title: 'Dentist',
      startsAt: new Date('2026-06-25T09:00:00.000Z'),
      endsAt: new Date('2026-06-25T10:00:00.000Z'),
      now: NOW,
    }),
  )
  const enqueue = vi.fn().mockResolvedValue(undefined)
  const update = makeUpdateCalendarEvent({
    calendarEvents,
    users: noUser,
    jobQueue: { enqueue },
    clock: { now: () => LATER },
  })
  return { calendarEvents, update, enqueue }
}

describe('updateCalendarEvent', () => {
  it('updates a field and bumps the timestamp', async () => {
    const { update } = await setup()
    const view = await update(OWNER_ID, ID, { title: 'Dentist appointment' })
    expect(view.title).toBe('Dentist appointment')
    expect(view.updatedAt).toBe(LATER.toISOString())
  })

  it('arms reminder jobs for future offsets added on edit', async () => {
    const { update, enqueue } = await setup()
    await update(OWNER_ID, ID, { reminders: [30] })
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'event-reminder',
        payload: { eventId: ID, userId: OWNER_ID, minutesBefore: 30 },
        runAt: new Date('2026-06-25T08:30:00.000Z'),
      }),
    )
  })

  it('rejects an unknown event', async () => {
    const { update } = await setup()
    await expect(
      update(OWNER_ID, OTHER_ID, { title: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundError)
  })

  it('hides events owned by someone else', async () => {
    const { update } = await setup()
    await expect(update(OTHER_ID, ID, { title: 'x' })).rejects.toBeInstanceOf(
      NotFoundError,
    )
  })

  it('shifts a series time-of-day but keeps its recurrence anchor date', async () => {
    const calendarEvents = new InMemoryCalendarEventRepository()
    const SERIES = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    await calendarEvents.save(
      CalendarEvent.create({
        id: asEntityId(SERIES),
        ownerId: asEntityId(OWNER_ID),
        title: 'English Class',
        startsAt: new Date('2025-02-26T18:00:00.000Z'),
        endsAt: new Date('2025-02-26T18:50:00.000Z'),
        recurrence: {
          freq: 'weekly',
          interval: 1,
          byWeekday: [3],
          startDate: '2025-02-26',
        },
        now: NOW,
      }),
    )
    const update = makeUpdateCalendarEvent({
      calendarEvents,
      users: noUser,
      jobQueue: { enqueue: vi.fn().mockResolvedValue(undefined) },
      clock: { now: () => LATER },
    })

    // Editing "all events" from the July 15 occurrence, moved to 19:00.
    const view = await update(OWNER_ID, SERIES, {
      startsAt: '2026-07-15T19:00:00.000Z',
      endsAt: '2026-07-15T19:50:00.000Z',
    })

    expect(view.startsAt).toBe('2025-02-26T19:00:00.000Z')
    expect(view.endsAt).toBe('2025-02-26T19:50:00.000Z')
    expect(view.recurrence?.freq).toBe('weekly')
  })

  it("anchors a late series edit on the owner's local date", async () => {
    const calendarEvents = new InMemoryCalendarEventRepository()
    const SERIES = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    // Tuesday 2026-07-07 22:00 in Sao Paulo.
    await calendarEvents.save(
      CalendarEvent.create({
        id: asEntityId(SERIES),
        ownerId: asEntityId(OWNER_ID),
        title: 'Late class',
        startsAt: new Date('2026-07-08T01:00:00.000Z'),
        endsAt: new Date('2026-07-08T02:00:00.000Z'),
        recurrence: { freq: 'weekly', interval: 1, startDate: '2026-07-07' },
        now: NOW,
      }),
    )
    const owner = User.createGuest({
      id: asEntityId(OWNER_ID),
      displayName: 'Owner',
      locale: 'pt-BR',
      timezone: 'America/Sao_Paulo',
      createdAt: NOW,
    })
    const update = makeUpdateCalendarEvent({
      calendarEvents,
      users: { findById: async () => owner },
      jobQueue: { enqueue: vi.fn().mockResolvedValue(undefined) },
      clock: { now: () => LATER },
    })

    // Moved to 20:00 Sao Paulo from the July 14 occurrence.
    const view = await update(OWNER_ID, SERIES, {
      startsAt: '2026-07-14T23:00:00.000Z',
      endsAt: '2026-07-15T00:00:00.000Z',
    })

    expect(view.startsAt).toBe('2026-07-07T23:00:00.000Z')
  })

  it("keeps an all-day series on its own date whatever the owner's zone", async () => {
    const calendarEvents = new InMemoryCalendarEventRepository()
    const SERIES = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    await calendarEvents.save(
      CalendarEvent.create({
        id: asEntityId(SERIES),
        ownerId: asEntityId(OWNER_ID),
        title: 'Rent',
        startsAt: new Date('2026-07-07T00:00:00.000Z'),
        endsAt: new Date('2026-07-08T00:00:00.000Z'),
        allDay: true,
        recurrence: { freq: 'monthly', interval: 1, startDate: '2026-07-07' },
        now: NOW,
      }),
    )
    const owner = User.createGuest({
      id: asEntityId(OWNER_ID),
      displayName: 'Owner',
      locale: 'pt-BR',
      timezone: 'America/Sao_Paulo',
      createdAt: NOW,
    })
    const update = makeUpdateCalendarEvent({
      calendarEvents,
      users: { findById: async () => owner },
      jobQueue: { enqueue: vi.fn().mockResolvedValue(undefined) },
      clock: { now: () => LATER },
    })

    const view = await update(OWNER_ID, SERIES, {
      startsAt: '2026-08-07T00:00:00.000Z',
      endsAt: '2026-08-08T00:00:00.000Z',
    })

    expect(view.startsAt).toBe('2026-07-07T00:00:00.000Z')
    expect(view.endsAt).toBe('2026-07-08T00:00:00.000Z')
  })
})
