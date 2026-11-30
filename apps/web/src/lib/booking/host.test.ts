import { describe, expect, it } from 'vitest'
import type { BookingView, CalendarConnectionView } from '@lifedeck/application'
import {
  DEFAULT_WEEKLY,
  bookedEventIds,
  bookingPageUrl,
  draftToWeekly,
  draftToWindows,
  meetReadiness,
  serviceKinds,
  videoProviderOfKind,
  videoReadiness,
  minutesToTime,
  needsOutcome,
  partitionBookings,
  suggestSlug,
  timeToMinutes,
  weeklyToDraft,
  whatsappShareUrl,
} from '@/lib/booking/host'

const NOW = new Date('2026-06-20T12:00:00.000Z')

function booking(overrides: Partial<BookingView>): BookingView {
  return {
    id: crypto.randomUUID(),
    serviceId: crypto.randomUUID(),
    serviceName: 'Class',
    client: null,
    startsAt: '2026-06-21T10:00:00.000Z',
    endsAt: '2026-06-21T10:30:00.000Z',
    status: 'confirmed',
    source: 'public',
    calendarEventId: null,
    meetingUrl: null,
    seriesId: null,
    clientTimezone: null,
    note: null,
    cancelReason: null,
    createdAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('time fields', () => {
  it('round-trips minutes and clock strings', () => {
    expect(minutesToTime(0)).toBe('00:00')
    expect(minutesToTime(9 * 60 + 5)).toBe('09:05')
    expect(minutesToTime(1440)).toBe('24:00')
    expect(timeToMinutes('9:30')).toBe(570)
    expect(timeToMinutes('24:00')).toBe(1440)
  })

  it('rejects malformed or out of range times', () => {
    expect(timeToMinutes('')).toBeNull()
    expect(timeToMinutes('10:75')).toBeNull()
    expect(timeToMinutes('24:30')).toBeNull()
    expect(timeToMinutes('ten')).toBeNull()
  })
})

describe('weekly draft', () => {
  it('turns stored windows into seven sorted day rows', () => {
    const draft = weeklyToDraft([
      { weekday: 1, startMinute: 840, endMinute: 1020 },
      { weekday: 1, startMinute: 540, endMinute: 720 },
    ])
    expect(draft).toHaveLength(7)
    expect(draft[0]).toEqual([])
    expect(draft[1]).toEqual([
      { start: '09:00', end: '12:00' },
      { start: '14:00', end: '17:00' },
    ])
  })

  it('round-trips the default week', () => {
    const result = draftToWeekly(weeklyToDraft(DEFAULT_WEEKLY))
    expect(result).toEqual({ ok: true, weekly: [...DEFAULT_WEEKLY] })
  })

  it('reports the first day with an inverted or overlapping window', () => {
    const inverted = weeklyToDraft([])
    inverted[3] = [{ start: '12:00', end: '09:00' }]
    expect(draftToWeekly(inverted)).toEqual({ ok: false, weekday: 3 })

    const overlap = weeklyToDraft([])
    overlap[2] = [
      { start: '13:00', end: '15:00' },
      { start: '09:00', end: '13:30' },
    ]
    expect(draftToWeekly(overlap)).toEqual({ ok: false, weekday: 2 })
  })

  it('validates a single override day', () => {
    expect(draftToWindows([])).toEqual([])
    expect(draftToWindows([{ start: '08:00', end: 'x' }])).toBeNull()
    expect(draftToWindows([{ start: '08:00', end: '10:00' }])).toEqual([
      { startMinute: 480, endMinute: 600 },
    ])
  })
})

describe('links', () => {
  it('suggests a valid slug from a display name', () => {
    expect(suggestSlug('  Ana Lúcia Inglês! ')).toBe('ana-lucia-ingles')
    expect(suggestSlug('a'.repeat(39) + ' b')).toBe('a'.repeat(39))
  })

  it('builds the public link and the WhatsApp share link', () => {
    expect(bookingPageUrl('https://app.test/', 'ana')).toBe(
      'https://app.test/b/ana',
    )
    expect(whatsappShareUrl('Book: https://app.test/b/ana')).toBe(
      'https://wa.me/?text=Book%3A%20https%3A%2F%2Fapp.test%2Fb%2Fana',
    )
  })
})

describe('booking buckets', () => {
  it('splits pending, upcoming and past in reading order', () => {
    const later = booking({
      startsAt: '2026-06-22T10:00:00.000Z',
      endsAt: '2026-06-22T10:30:00.000Z',
    })
    const sooner = booking({})
    const pending = booking({ status: 'pending' })
    const done = booking({
      startsAt: '2026-06-19T10:00:00.000Z',
      endsAt: '2026-06-19T10:30:00.000Z',
    })
    const cancelled = booking({
      status: 'cancelled',
      startsAt: '2026-06-18T10:00:00.000Z',
    })
    const buckets = partitionBookings(
      [later, cancelled, pending, done, sooner],
      NOW,
    )
    expect(buckets.pending).toEqual([pending])
    expect(buckets.upcoming).toEqual([sooner, later])
    expect(buckets.past).toEqual([done, cancelled])
    expect(needsOutcome(done, NOW)).toBe(true)
    expect(needsOutcome(sooner, NOW)).toBe(false)
    expect(needsOutcome(cancelled, NOW)).toBe(false)
  })

  it('collects the calendar events that belong to live bookings', () => {
    const ids = bookedEventIds([
      booking({ calendarEventId: 'e1' }),
      booking({ calendarEventId: 'e2', status: 'cancelled' }),
      booking({ calendarEventId: null }),
      booking({ calendarEventId: 'e3', status: 'completed' }),
    ])
    expect([...ids]).toEqual(['e1', 'e3'])
  })
})

describe('meetReadiness', () => {
  function connection(
    overrides: Partial<CalendarConnectionView>,
  ): CalendarConnectionView {
    return {
      id: crypto.randomUUID(),
      provider: 'google',
      accountEmail: 'host@example.com',
      isDefault: false,
      connectedAt: '2026-06-01T10:00:00.000Z',
      ...overrides,
    }
  }

  it('needs a calendar when none is connected or the list is unknown', () => {
    expect(meetReadiness(undefined)).toBe('no-calendar')
    expect(meetReadiness([])).toBe('no-calendar')
  })

  it('is ready when the default connection is Google', () => {
    expect(
      meetReadiness([
        connection({ provider: 'apple' }),
        connection({ provider: 'google', isDefault: true }),
      ]),
    ).toBe('ready')
  })

  it('flags a default calendar that cannot create Meet links', () => {
    expect(
      meetReadiness([
        connection({ provider: 'google' }),
        connection({ provider: 'apple', isDefault: true }),
      ]),
    ).toBe('not-google')
  })

  it('falls back to the oldest connection when none is marked default', () => {
    expect(
      meetReadiness([
        connection({
          provider: 'google',
          connectedAt: '2026-06-02T10:00:00.000Z',
        }),
        connection({
          provider: 'calcom',
          connectedAt: '2026-06-01T10:00:00.000Z',
        }),
      ]),
    ).toBe('not-google')
  })
})

describe('video readiness', () => {
  const views = [
    {
      provider: 'zoom' as const,
      available: true,
      connection: {
        id: 'c1',
        accountEmail: null,
        connectedAt: '2026-11-29T00:00:00.000Z',
      },
    },
    { provider: 'teams' as const, available: true, connection: null },
  ]

  it('tells a connected, a missing and an unconfigured provider apart', () => {
    expect(videoReadiness('zoom', views)).toBe('ready')
    expect(videoReadiness('teams', views)).toBe('not-connected')
    expect(videoReadiness('zoom', undefined)).toBe('unavailable')
    expect(videoReadiness('teams', [{ ...views[1]!, available: false }])).toBe(
      'unavailable',
    )
  })

  it('maps only the Zoom and Teams kinds to a provider', () => {
    expect(videoProviderOfKind('online-zoom')).toBe('zoom')
    expect(videoProviderOfKind('online-meet')).toBeNull()
  })

  it('offers a video kind only when available or already in use', () => {
    expect(serviceKinds(views, 'online-meet')).toEqual([
      'online-meet',
      'online-zoom',
      'online-teams',
      'online-link',
      'in-person',
      'phone',
    ])
    expect(serviceKinds(undefined, 'online-teams')).toEqual([
      'online-meet',
      'online-teams',
      'online-link',
      'in-person',
      'phone',
    ])
  })
})
