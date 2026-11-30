import { ValidationError } from '@/shared/domain-error'
import {
  civilDate,
  civilTime,
  zonedWallTimeToInstant,
} from '@/value-objects/time-zone'

// A client books at most twelve sessions at once so one form cannot block a
// host's calendar for months; the host can plan up to a year of weekly sessions.
export const MAX_SERIES_SESSIONS = { client: 12, host: 52 } as const
const MAX_SPAN_DAYS = 366
const DAY_MS = 86_400_000
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export type BookingRepeatInput = {
  weekdays: number[]
  count?: number | null
  until?: string | null
}

export type BookingRepeat = {
  weekdays: number[]
  count: number | null
  until: string | null
}

export function validateBookingRepeat(
  input: BookingRepeatInput,
  maxSessions: number,
): BookingRepeat {
  const weekdays = [...new Set(input.weekdays)].sort((a, b) => a - b)
  if (weekdays.length === 0 || weekdays.some(day => !isWeekday(day))) {
    throw new ValidationError('Pick at least one weekday from 0 to 6.')
  }
  const count = input.count ?? null
  const until = input.until ?? null
  if (count === null && until === null) {
    throw new ValidationError(
      'A series needs a number of sessions or an end date.',
    )
  }
  if (
    count !== null &&
    (!Number.isInteger(count) || count < 2 || count > maxSessions)
  ) {
    throw new ValidationError(`A series has from 2 to ${maxSessions} sessions.`)
  }
  if (until !== null && !DATE_PATTERN.test(until)) {
    throw new ValidationError('The end date must be YYYY-MM-DD.')
  }
  return { weekdays, count, until }
}

function isWeekday(day: number): boolean {
  return Number.isInteger(day) && day >= 0 && day <= 6
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)
}

function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay()
}

/**
 * Every start of a weekly series, the first one included, at the same wall
 * clock time in the page zone so a DST change never shifts the class.
 */
export function expandBookingSeries(input: {
  firstStart: Date
  timeZone: string
  repeat: BookingRepeat
  maxSessions: number
}): Date[] {
  const { firstStart, timeZone, repeat, maxSessions } = input
  const firstDate = civilDate(firstStart, timeZone)
  const { hour, minute } = civilTime(firstStart, timeZone)
  const limit = Math.min(repeat.count ?? maxSessions, maxSessions)
  const starts = [firstStart]
  for (let day = 1; day < MAX_SPAN_DAYS && starts.length < limit; day += 1) {
    const date = addDays(firstDate, day)
    if (repeat.until !== null && date > repeat.until) {
      break
    }
    if (repeat.weekdays.includes(weekdayOf(date))) {
      starts.push(zonedWallTimeToInstant(date, hour, minute, 0, timeZone))
    }
  }
  if (starts.length < 2) {
    throw new ValidationError('This series has only one session.')
  }
  return starts
}
