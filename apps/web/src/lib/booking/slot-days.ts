import type { BookableSlotView } from '@lifedeck/application'

const DAY_MS = 86_400_000

export type SlotDay = { date: string; slots: BookableSlotView[] }

export function civilDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso))
}

// Slots arrive sorted from the API; grouping keeps that order per day.
export function groupSlotsByDay(
  slots: BookableSlotView[],
  timeZone: string,
): SlotDay[] {
  const days = new Map<string, BookableSlotView[]>()
  for (const slot of slots) {
    const date = civilDate(slot.startsAt, timeZone)
    days.set(date, [...(days.get(date) ?? []), slot])
  }
  return [...days].map(([date, daySlots]) => ({ date, slots: daySlots }))
}

export function formatSlotTime(
  iso: string,
  locale: string,
  timeZone: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

export function formatSlotMoment(
  iso: string,
  locale: string,
  timeZone: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number) as [
    number,
    number,
    number,
  ]
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10)
}

// A day of margin on each side catches the hours a page's edge dates spill
// past its 24-hour steps, whatever the viewer zone.
export function slotPage(
  start: Date,
  page: number,
  days: number,
  timeZone: string,
): { dates: string[]; query: { from: string; to: string } } {
  const first = addDays(civilDate(start.toISOString(), timeZone), page * days)
  const pageStart = start.getTime() + page * days * DAY_MS
  const from = page === 0 ? pageStart : pageStart - DAY_MS
  return {
    dates: Array.from({ length: days }, (_, index) => addDays(first, index)),
    query: {
      from: new Date(from).toISOString(),
      to: new Date(pageStart + (days + 1) * DAY_MS).toISOString(),
    },
  }
}

const noon = (date: string) => new Date(`${date}T12:00:00.000Z`)

function formatDay(
  date: string,
  locale: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options })
    .format(noon(date))
    .replace(/\.$/, '')
}

export function dayParts(
  date: string,
  locale: string,
): { weekday: string; day: string; month: string } {
  return {
    weekday: formatDay(date, locale, { weekday: 'short' }),
    day: formatDay(date, locale, { day: 'numeric' }),
    month: formatDay(date, locale, { month: 'short' }),
  }
}

export function formatSlotDayLong(date: string, locale: string): string {
  return formatDay(date, locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

export function formatDayRange(dates: string[], locale: string): string {
  const first = dates[0] as string
  const last = dates[dates.length - 1] as string
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).formatRange(noon(first), noon(last))
}

export type DayPeriod = 'morning' | 'afternoon' | 'evening'

export function dayPeriod(iso: string, timeZone: string): DayPeriod {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(new Date(iso)),
  )
  if (hour < 12) return 'morning'
  if (hour < 18) return 'afternoon'
  return 'evening'
}

export function timeZoneOptions(current: string): string[] {
  const known = Intl.supportedValuesOf('timeZone')
  return known.includes(current) ? known : [current, ...known]
}
