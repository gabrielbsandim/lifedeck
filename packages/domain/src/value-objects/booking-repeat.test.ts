import { describe, expect, it } from 'vitest'
import { ValidationError } from '@/shared/domain-error'
import {
  MAX_SERIES_SESSIONS,
  expandBookingSeries,
  validateBookingRepeat,
} from '@/value-objects/booking-repeat'

const ZONE = 'America/Sao_Paulo'
// Monday 2026-11-30 at 10:00 in São Paulo.
const MONDAY = new Date('2026-11-30T13:00:00.000Z')

describe('validateBookingRepeat', () => {
  it('sorts and dedupes the weekdays', () => {
    expect(
      validateBookingRepeat({ weekdays: [5, 1, 5], count: 4 }, 12),
    ).toEqual({ weekdays: [1, 5], count: 4, until: null })
  })

  it.each([
    [{ weekdays: [], count: 4 }, 'weekday'],
    [{ weekdays: [7], count: 4 }, 'weekday'],
    [{ weekdays: [1] }, 'number of sessions or an end date'],
    [{ weekdays: [1], count: 1 }, 'from 2 to 12'],
    [{ weekdays: [1], count: 13 }, 'from 2 to 12'],
    [{ weekdays: [1], until: '31/12/2026' }, 'YYYY-MM-DD'],
  ])('rejects %o', (input, message) => {
    expect(() => validateBookingRepeat(input, 12)).toThrow(message)
  })

  it('keeps the caps for clients below the host', () => {
    expect(MAX_SERIES_SESSIONS.client).toBeLessThan(MAX_SERIES_SESSIONS.host)
  })
})

describe('expandBookingSeries', () => {
  it('books Monday and Friday at the same wall clock time', () => {
    const starts = expandBookingSeries({
      firstStart: MONDAY,
      timeZone: ZONE,
      repeat: { weekdays: [1, 5], count: 4, until: null },
      maxSessions: 12,
    })
    expect(starts.map(start => start.toISOString())).toEqual([
      '2026-11-30T13:00:00.000Z',
      '2026-12-04T13:00:00.000Z',
      '2026-12-07T13:00:00.000Z',
      '2026-12-11T13:00:00.000Z',
    ])
  })

  it('stops at the end date, inclusive, and at the cap', () => {
    const until = expandBookingSeries({
      firstStart: MONDAY,
      timeZone: ZONE,
      repeat: { weekdays: [1], count: null, until: '2026-12-14' },
      maxSessions: 12,
    })
    expect(until).toHaveLength(3)
    const capped = expandBookingSeries({
      firstStart: MONDAY,
      timeZone: ZONE,
      repeat: {
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        count: null,
        until: '2027-06-01',
      },
      maxSessions: 12,
    })
    expect(capped).toHaveLength(12)
  })

  it('keeps the local hour across a DST change', () => {
    const starts = expandBookingSeries({
      firstStart: new Date('2026-03-23T14:00:00.000Z'),
      timeZone: 'Europe/Lisbon',
      repeat: { weekdays: [1], count: 2, until: null },
      maxSessions: 12,
    })
    expect(starts[1]?.toISOString()).toBe('2026-03-30T13:00:00.000Z')
  })

  it('refuses a series that ends before a second session', () => {
    expect(() =>
      expandBookingSeries({
        firstStart: MONDAY,
        timeZone: ZONE,
        repeat: { weekdays: [1], count: null, until: '2026-12-01' },
        maxSessions: 12,
      }),
    ).toThrow(ValidationError)
  })
})
