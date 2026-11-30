// Same as apps/web/src/lib/booking/series.ts. Keep the two in sync.
import type { BookingRepeatInputDto } from '@lifedeck/application'
import { MAX_SERIES_SESSIONS, zonedWallTimeToInstant } from '@lifedeck/domain'

export const CLIENT_MAX_SESSIONS = MAX_SERIES_SESSIONS.client
export const HOST_MAX_SESSIONS = MAX_SERIES_SESSIONS.host

// Monday first, the way a week reads in every locale the app speaks.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
// 2024-01-07 was a Sunday, so day n of that week is weekday n.
const SUNDAY = Date.UTC(2024, 0, 7, 12)

export type WeekdayOption = { value: number; label: string }

export function weekdayOptions(locale: string): WeekdayOption[] {
  const format = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    timeZone: 'UTC',
  })
  return WEEK_ORDER.map(value => ({
    value,
    label: format.format(new Date(SUNDAY + value * 86_400_000)),
  }))
}

export function toggleWeekday(days: readonly number[], day: number): number[] {
  return days.includes(day)
    ? days.filter(item => item !== day)
    : [...days, day].sort((a, b) => a - b)
}

/** The instant of a wall-clock date and time in the page's zone, or null. */
export function startInstant(
  date: string,
  time: string,
  timeZone: string,
): string | null {
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date)
  const match = /^(\d{2}):(\d{2})$/.exec(time)
  if (!dateOk || !match) {
    return null
  }
  return zonedWallTimeToInstant(
    date,
    Number(match[1]),
    Number(match[2]),
    0,
    timeZone,
  ).toISOString()
}

// The first session's weekday always repeats, so "every Monday" needs no tick.
export function repeatInput(
  firstStart: string,
  timeZone: string,
  weekdays: readonly number[],
  count: number,
): BookingRepeatInputDto {
  const first = weekdayIn(firstStart, timeZone)
  return {
    weekdays: [...new Set([first, ...weekdays])].sort((a, b) => a - b),
    count,
  }
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
}

export function weekdayIn(instant: string, timeZone: string): number {
  const name = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone,
  }).format(new Date(instant))
  return WEEKDAY_INDEX[name] ?? 0
}

export function sessionCounts(max: number): number[] {
  return Array.from({ length: max - 1 }, (_, index) => index + 2)
}
