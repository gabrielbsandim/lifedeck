import { describe, expect, it } from 'vitest'
import {
  addDays,
  civilDate,
  dayParts,
  dayPeriod,
  formatDayRange,
  formatSlotDayLong,
  formatSlotMoment,
  formatSlotTime,
  groupSlotsByDay,
  slotPage,
  timeZoneOptions,
} from '@/lib/booking/slot-days'

const slot = (startsAt: string) => ({ startsAt, endsAt: startsAt })

describe('slot days', () => {
  it('reads the civil date in the viewer zone', () => {
    expect(civilDate('2026-06-23T02:00:00.000Z', 'UTC')).toBe('2026-06-23')
    expect(civilDate('2026-06-23T02:00:00.000Z', 'America/Sao_Paulo')).toBe(
      '2026-06-22',
    )
  })

  it('groups slots by day in order', () => {
    const days = groupSlotsByDay(
      [
        slot('2026-06-22T23:00:00.000Z'),
        slot('2026-06-23T10:00:00.000Z'),
        slot('2026-06-23T11:00:00.000Z'),
      ],
      'UTC',
    )
    expect(days.map(day => [day.date, day.slots.length])).toEqual([
      ['2026-06-22', 1],
      ['2026-06-23', 2],
    ])
  })

  it('formats times and days for the locale', () => {
    expect(formatSlotTime('2026-06-23T13:30:00.000Z', 'pt-BR', 'UTC')).toBe(
      '13:30',
    )
    expect(formatSlotDayLong('2026-06-23', 'en-US')).toBe('Tuesday, June 23')
    expect(
      formatSlotMoment('2026-06-23T13:30:00.000Z', 'en-US', 'UTC'),
    ).toContain('Tuesday')
  })

  it('splits a date into the parts a day chip shows, without trailing dots', () => {
    expect(dayParts('2026-12-16', 'en-US')).toEqual({
      weekday: 'Wed',
      day: '16',
      month: 'Dec',
    })
    expect(dayParts('2026-12-16', 'pt-BR')).toEqual({
      weekday: 'qua',
      day: '16',
      month: 'dez',
    })
  })

  it('names the range a page of days covers', () => {
    expect(formatDayRange(['2026-12-16', '2026-12-22'], 'en-US')).toMatch(
      /^Dec 16\s*–\s*22$/,
    )
  })

  it('adds civil days across month and year ends', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('opens the first page on today and asks from now', () => {
    const now = new Date('2026-12-16T02:00:00.000Z')

    const first = slotPage(now, 0, 7, 'America/Sao_Paulo')

    expect(first.dates).toEqual([
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
    ])
    expect(first.query).toEqual({
      from: '2026-12-16T02:00:00.000Z',
      to: '2026-12-24T02:00:00.000Z',
    })
  })

  it('pages on by whole days with a day of margin each side', () => {
    const now = new Date('2026-12-16T02:00:00.000Z')

    const second = slotPage(now, 1, 7, 'UTC')

    expect(second.dates[0]).toBe('2026-12-23')
    expect(second.dates.at(-1)).toBe('2026-12-29')
    expect(second.query).toEqual({
      from: '2026-12-22T02:00:00.000Z',
      to: '2026-12-31T02:00:00.000Z',
    })
  })

  it('places a time in the morning, afternoon or evening of its zone', () => {
    expect(dayPeriod('2026-12-16T11:59:00.000Z', 'UTC')).toBe('morning')
    expect(dayPeriod('2026-12-16T12:00:00.000Z', 'UTC')).toBe('afternoon')
    expect(dayPeriod('2026-12-16T18:00:00.000Z', 'UTC')).toBe('evening')
    expect(dayPeriod('2026-12-16T00:30:00.000Z', 'UTC')).toBe('morning')
    expect(dayPeriod('2026-12-16T21:00:00.000Z', 'Asia/Tokyo')).toBe('morning')
  })

  it('keeps the viewer zone selectable even when the list lacks it', () => {
    expect(timeZoneOptions('UTC')).toContain('America/Sao_Paulo')
    expect(timeZoneOptions('Mars/Base')[0]).toBe('Mars/Base')
  })
})
