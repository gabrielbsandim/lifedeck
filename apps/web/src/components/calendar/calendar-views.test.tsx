import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { CalendarEventView } from '@lifedeck/application'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { CalendarAgenda } from '@/components/calendar/calendar-agenda'
import { CalendarMonthView } from '@/components/calendar/calendar-month-view'
import { CalendarWeekStrip } from '@/components/calendar/calendar-week-strip'

const en = getMessages('en')
const t = en.calendar

function event(overrides: Partial<CalendarEventView> = {}): CalendarEventView {
  return {
    id: 'e1',
    ownerId: '00000000-0000-4000-8000-000000000001',
    title: 'Standup',
    description: null,
    location: null,
    startsAt: '2026-12-07T12:00:00.000Z',
    endsAt: '2026-12-07T12:30:00.000Z',
    allDay: false,
    reminders: [],
    recurrence: null,
    busy: true,
    conferenceUrl: null,
    recurring: false,
    seriesId: null,
    occurrenceStart: null,
    source: 'local',
    externalId: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

function withMessages(node: React.ReactNode) {
  return render(
    <MessagesProvider locale="en" messages={en}>
      {node}
    </MessagesProvider>,
  )
}

const WEEK = [
  '2026-12-06',
  '2026-12-07',
  '2026-12-08',
  '2026-12-09',
  '2026-12-10',
  '2026-12-11',
  '2026-12-12',
]

describe('CalendarAgenda', () => {
  const props = {
    days: WEEK,
    today: '2026-12-07',
    timeZone: 'UTC',
    locale: 'en',
  }

  it('says the range is empty when no day has events', () => {
    withMessages(
      <CalendarAgenda
        {...props}
        eventsByDay={new Map([['2026-12-07', []]])}
        onSelectEvent={vi.fn()}
      />,
    )

    expect(screen.getByText(t.noEventsDay)).toBeVisible()
  })

  it('lists only the days with events, with time, origin and booking badge', () => {
    const onSelectEvent = vi.fn()
    const synced = event({ id: 'g', source: 'google', title: '' })
    const allDay = event({ id: 'a', allDay: true, title: 'Holiday' })
    withMessages(
      <CalendarAgenda
        {...props}
        eventsByDay={
          new Map([
            ['2026-12-07', [event(), synced]],
            ['2026-12-09', [allDay]],
          ])
        }
        bookedIds={new Set(['e1'])}
        onSelectEvent={onSelectEvent}
      />,
    )

    expect(screen.getByText('7')).toHaveClass('text-brand-accent')
    expect(screen.getByText('9')).toHaveClass('text-ink-800')
    expect(screen.queryByText('8')).toBeNull()
    const standup = screen.getByRole('button', { name: /Standup/ })
    expect(standup).toHaveTextContent('12:00 PM')
    expect(standup).toHaveTextContent(en.bookingHost.calendarBadge)
    expect(standup).toHaveTextContent(t.title)
    const untitled = screen.getByRole('button', {
      name: new RegExp(t.untitled),
    })
    expect(untitled).toHaveTextContent(t.syncedTag)
    expect(untitled).not.toHaveTextContent(en.bookingHost.calendarBadge)
    expect(screen.getByRole('button', { name: /Holiday/ })).toHaveTextContent(
      t.allDay,
    )

    fireEvent.click(standup)
    expect(onSelectEvent).toHaveBeenCalledWith(event())
  })
})

describe('CalendarWeekStrip', () => {
  it('marks the selected day and today, dots up to two events and selects a day', () => {
    const onSelect = vi.fn()
    const { container } = render(
      <CalendarWeekStrip
        days={WEEK}
        selectedDay="2026-12-08"
        today="2026-12-07"
        locale="en"
        eventsByDay={
          new Map([
            ['2026-12-08', [event(), event({ id: 'e2' }), event({ id: 'e3' })]],
            ['2026-12-09', [event({ source: 'google' })]],
          ])
        }
        onSelect={onSelect}
      />,
    )

    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(7)
    expect(buttons[2]).toHaveClass('bg-brand-600')
    expect(within(buttons[1]!).getByText('7')).toHaveClass('text-brand-accent')
    expect(within(buttons[3]!).getByText('9')).toHaveClass('text-ink-800')
    expect(buttons[2]!.querySelectorAll('.rounded-full')).toHaveLength(2)
    expect(container.querySelectorAll('.h-1.w-1')).toHaveLength(3)

    fireEvent.click(buttons[4]!)
    expect(onSelect).toHaveBeenCalledWith('2026-12-10')
  })
})

describe('CalendarMonthView', () => {
  const base = {
    anchor: '2026-12-15',
    today: '2026-12-07',
    selectedDay: '2026-12-08',
    locale: 'en',
    onSelectDay: vi.fn(),
    onSelectEvent: vi.fn(),
  }

  it('shows the month on mobile with dots and outside days faded', () => {
    const onSelectDay = vi.fn()
    withMessages(
      <CalendarMonthView
        {...base}
        variant="mobile"
        onSelectDay={onSelectDay}
        eventsByDay={
          new Map([
            [
              '2026-12-08',
              [
                event(),
                event({ id: 'e2' }),
                event({ id: 'e3' }),
                event({ id: 'e4' }),
              ],
            ],
          ])
        }
      />,
    )

    const days = screen.getAllByRole('button')
    expect(days.length % 7).toBe(0)
    const selected = days.find(day =>
      day.classList.contains('border-brand-600'),
    )
    expect(selected).toHaveTextContent('8')
    expect(selected!.querySelectorAll('.h-\\[5px\\]')).toHaveLength(3)
    expect(days[0]).toHaveClass('opacity-40')
    expect(
      screen.getAllByText('7').find(n => n.classList.contains('bg-brand-600')),
    ).toBeTruthy()

    fireEvent.click(selected!)
    expect(onSelectDay).toHaveBeenCalledWith('2026-12-08')
  })

  it('shows chips and an overflow count on desktop, opening events by click or key', () => {
    const onSelectDay = vi.fn()
    const onSelectEvent = vi.fn()
    withMessages(
      <CalendarMonthView
        {...base}
        variant="desktop"
        onSelectDay={onSelectDay}
        onSelectEvent={onSelectEvent}
        eventsByDay={
          new Map([
            [
              '2026-12-08',
              [
                event(),
                event({ id: 'e2', title: '', source: 'google' }),
                event({ id: 'e3' }),
              ],
            ],
          ])
        }
      />,
    )

    expect(screen.getByText(t.moreEvents.replace('{count}', '1'))).toBeVisible()
    const chip = screen.getByRole('button', { name: 'Standup' })
    fireEvent.click(chip)
    fireEvent.keyDown(screen.getByRole('button', { name: t.untitled }), {
      key: 'Enter',
    })
    fireEvent.keyDown(chip, { key: ' ' })
    fireEvent.keyDown(chip, { key: 'Tab' })

    expect(onSelectEvent).toHaveBeenCalledTimes(3)
    expect(onSelectDay).not.toHaveBeenCalled()

    const today = screen
      .getAllByText('7')
      .find(node => node.classList.contains('bg-brand-600'))
    fireEvent.click(today!.closest('button')!)
    expect(onSelectDay).toHaveBeenCalledWith('2026-12-07')
  })
})
