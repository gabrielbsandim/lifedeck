import { describe, expect, it } from 'vitest'
import {
  CLIENT_MAX_SESSIONS,
  HOST_MAX_SESSIONS,
  repeatInput,
  sessionCounts,
  startInstant,
  toggleWeekday,
  weekdayIn,
  weekdayOptions,
} from '@/lib/booking/series'

describe('series helpers', () => {
  it('lists the week Monday first in the locale', () => {
    const days = weekdayOptions('en-US')
    expect(days.map(day => day.value)).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(days[0]!.label).toBe('Mon')
    expect(days[6]!.label).toBe('Sun')
  })

  it('toggles a weekday and keeps the list sorted', () => {
    expect(toggleWeekday([1], 5)).toEqual([1, 5])
    expect(toggleWeekday([5, 1], 0)).toEqual([0, 1, 5])
    expect(toggleWeekday([1, 5], 1)).toEqual([5])
  })

  it('reads a wall time in the page zone', () => {
    expect(startInstant('2026-06-22', '10:00', 'America/Sao_Paulo')).toBe(
      '2026-06-22T13:00:00.000Z',
    )
    expect(startInstant('22/06/2026', '10:00', 'UTC')).toBeNull()
    expect(startInstant('2026-06-22', '', 'UTC')).toBeNull()
  })

  it('always repeats the first session weekday', () => {
    const monday = '2026-06-22T13:00:00.000Z'
    expect(weekdayIn(monday, 'America/Sao_Paulo')).toBe(1)
    expect(repeatInput(monday, 'America/Sao_Paulo', [5], 8)).toEqual({
      weekdays: [1, 5],
      count: 8,
    })
    expect(repeatInput(monday, 'UTC', [1], 4).weekdays).toEqual([1])
  })

  it('offers 2 up to the cap', () => {
    expect(sessionCounts(CLIENT_MAX_SESSIONS)).toHaveLength(11)
    expect(sessionCounts(HOST_MAX_SESSIONS).at(-1)).toBe(52)
  })
})
