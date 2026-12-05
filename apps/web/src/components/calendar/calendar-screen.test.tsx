import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { CalendarEventView } from '@lifedeck/application'
import { getMessages } from '@lifedeck/i18n'
import { stepAnchor } from '@lifedeck/client'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { CalendarScreen } from '@/components/calendar/calendar-screen'

const TODAY = '2026-12-07'

const PLAIN = { id: 'e1', recurring: false } as CalendarEventView
const SERIES = { id: 's1', recurring: true } as CalendarEventView

const useSession = vi.fn()
const useCalendarEvents = vi.fn()
const useBookings = vi.fn()
const remove = { mutate: vi.fn() }
let search = ''

vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
}))
vi.mock('@/lib/api/dates', () => ({
  browserTimeZone: () => 'Europe/Lisbon',
  todayIso: () => TODAY,
}))
vi.mock('@/lib/api/use-calendar-events', () => ({
  useCalendarEvents: (...args: unknown[]) => useCalendarEvents(...args),
  useDeleteCalendarEvent: () => remove,
}))
vi.mock('@/lib/api/use-booking', () => ({
  useBookings: (...args: unknown[]) => useBookings(...args),
}))
vi.mock('@/lib/booking/host', () => ({
  bookedEventIds: () => new Set(['e1']),
}))

type Pick = { onSelectEvent: (event: CalendarEventView) => void }

vi.mock('@/components/calendar/calendar-week-strip', () => ({
  CalendarWeekStrip: (props: {
    days: string[]
    selectedDay: string
    onSelect: (day: string) => void
  }) => (
    <button type="button" onClick={() => props.onSelect(props.days[2]!)}>
      strip {props.days[0]} selected {props.selectedDay}
    </button>
  ),
}))
vi.mock('@/components/calendar/calendar-agenda', () => ({
  CalendarAgenda: (props: Pick & { days: string[] }) => (
    <div>
      agenda {props.days.join(',')}
      <button type="button" onClick={() => props.onSelectEvent(PLAIN)}>
        open plain
      </button>
      <button type="button" onClick={() => props.onSelectEvent(SERIES)}>
        open series
      </button>
    </div>
  ),
}))
vi.mock('@/components/calendar/calendar-month-view', () => ({
  CalendarMonthView: (
    props: Pick & {
      variant: string
      anchor: string
      onSelectDay: (day: string) => void
    },
  ) => (
    <div>
      month {props.variant} {props.anchor}
      <button type="button" onClick={() => props.onSelectDay('2026-12-20')}>
        pick day {props.variant}
      </button>
    </div>
  ),
}))
vi.mock('@/components/calendar/event-detail-sheet', () => ({
  EventDetailSheet: (props: {
    event: CalendarEventView
    booked: boolean
    timeZone: string
    onClose: () => void
    onEdit: () => void
    onDelete: () => void
  }) => (
    <div role="dialog" aria-label="detail">
      {props.event.id} booked {String(props.booked)} in {props.timeZone}
      <button type="button" onClick={props.onClose}>
        close detail
      </button>
      <button type="button" onClick={props.onEdit}>
        edit detail
      </button>
      <button type="button" onClick={props.onDelete}>
        delete detail
      </button>
    </div>
  ),
}))
vi.mock('@/components/calendar/event-editor-dialog', () => ({
  EventEditorDialog: (props: {
    event: CalendarEventView | null
    defaultDay: string
    onClose: () => void
  }) => (
    <div role="dialog" aria-label="editor">
      editing {props.event?.id ?? 'new'} on {props.defaultDay}
      <button type="button" onClick={props.onClose}>
        close editor
      </button>
    </div>
  ),
}))
vi.mock('@/components/calendar/find-time-dialog', () => ({
  FindTimeDialog: (props: { onClose: () => void }) => (
    <button type="button" onClick={props.onClose}>
      close find time
    </button>
  ),
}))
vi.mock('@/components/calendar/calendar-connections-manager', () => ({
  CalendarConnectionsManager: (props: {
    enabled: boolean
    premium: boolean
  }) => (
    <p>
      connections {String(props.enabled)} {String(props.premium)}
    </p>
  ),
}))

const en = getMessages('en')
const t = en.calendar

const ALL = ['calendarSync', 'smartScheduling', 'booking']

function signedIn(
  entitlements: string[] = ALL,
  features: object = { calendar: true, booking: true },
  timezone = 'UTC',
) {
  useSession.mockReturnValue({
    isPending: false,
    data: { timezone, features, entitlements },
  })
}

function renderScreen() {
  const view = render(
    <MessagesProvider locale="en" messages={en}>
      <CalendarScreen />
    </MessagesProvider>,
  )
  const mobile = view.container.querySelector('.lg\\:hidden') as HTMLElement
  const desktop = view.container.querySelector('.lg\\:block') as HTMLElement
  return { ...view, mobile, desktop }
}

const refetch = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  search = ''
  useCalendarEvents.mockReturnValue({
    data: [],
    isPending: false,
    isError: false,
    refetch,
  })
  useBookings.mockReturnValue({ data: [] })
})

describe('CalendarScreen', () => {
  it('waits for the session', () => {
    useSession.mockReturnValue({ isPending: true, data: undefined })
    const { container } = renderScreen()

    expect(container.querySelector('h1')).toBeNull()
    expect(container.firstChild).not.toBeNull()
  })

  it('renders nothing where the calendar feature is off', () => {
    useSession.mockReturnValue({ isPending: false, data: undefined })
    const { container } = renderScreen()

    expect(container).toBeEmptyDOMElement()
    expect(useCalendarEvents).toHaveBeenCalledWith(expect.anything(), false)
  })

  it('sells the plan to an account without calendar sync', () => {
    signedIn([])
    renderScreen()

    expect(screen.getByRole('link', { name: t.upsellCta })).toHaveAttribute(
      'href',
      '/settings/billing',
    )
    expect(useBookings).toHaveBeenCalledWith(expect.anything(), false)
  })

  it('shows a skeleton while events load and a retry when they fail', () => {
    signedIn()
    useCalendarEvents.mockReturnValue({ isPending: true, isError: false })
    const { container, unmount } = renderScreen()
    expect(container.querySelectorAll('[aria-busy]')).toHaveLength(2)
    unmount()

    useCalendarEvents.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      refetch,
    })
    renderScreen()
    const alerts = screen.getAllByRole('alert')
    expect(alerts).toHaveLength(2)
    fireEvent.click(
      within(alerts[0]!).getByRole('button', { name: en.common.retry }),
    )
    expect(refetch).toHaveBeenCalledOnce()
  })

  it.each([
    ['connected', t.googleConnected],
    ['error', t.googleError],
  ])(
    'reports a Google connect that came back %s until dismissed',
    (status, text) => {
      search = `calendar=${status}`
      signedIn()
      renderScreen()

      fireEvent.click(screen.getByRole('button', { name: text }))

      expect(screen.queryByText(text)).toBeNull()
    },
  )

  it('ignores an unknown connect status', () => {
    search = 'calendar=maybe'
    signedIn()
    renderScreen()

    expect(screen.queryByText(t.googleConnected)).toBeNull()
    expect(screen.queryByText(t.googleError)).toBeNull()
    expect(screen.getByText('connections true true')).toBeVisible()
  })

  it('steps the mobile agenda by week and the month by month, and comes back today', () => {
    signedIn()
    const { mobile } = renderScreen()
    const nextWeek = stepAnchor('week', TODAY, 1)
    const nextMonth = stepAnchor('month', nextWeek, 1)

    fireEvent.click(within(mobile).getByRole('button', { name: t.next }))
    expect(mobile).toHaveTextContent(`selected ${nextWeek}`)
    fireEvent.click(within(mobile).getByRole('button', { name: /^strip/ }))

    fireEvent.click(within(mobile).getByRole('button', { name: t.month }))
    expect(
      within(mobile).getByRole('button', { name: t.month }),
    ).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(mobile).getByRole('button', { name: t.next }))
    expect(mobile).toHaveTextContent(`month mobile ${nextMonth}`)
    expect(mobile).toHaveTextContent(`agenda ${nextMonth}`)
    fireEvent.click(within(mobile).getByRole('button', { name: t.previous }))
    expect(mobile).toHaveTextContent(`month mobile ${nextWeek}`)

    fireEvent.click(
      within(mobile).getByRole('button', { name: 'pick day mobile' }),
    )
    expect(mobile).toHaveTextContent('agenda 2026-12-20')
    fireEvent.click(within(mobile).getByRole('button', { name: t.today }))
    expect(mobile).toHaveTextContent(`agenda ${TODAY}`)

    fireEvent.click(within(mobile).getByRole('button', { name: t.agenda }))
    fireEvent.click(within(mobile).getByRole('button', { name: t.previous }))
    expect(mobile).toHaveTextContent(
      `selected ${stepAnchor('week', TODAY, -1)}`,
    )
  })

  it('adds an event on the selected day from the mobile button', () => {
    signedIn()
    const { mobile } = renderScreen()

    fireEvent.click(within(mobile).getByRole('button', { name: t.addEvent }))
    expect(screen.getByRole('dialog', { name: 'editor' })).toHaveTextContent(
      `editing new on ${TODAY}`,
    )
    fireEvent.click(screen.getByRole('button', { name: 'close editor' }))
    expect(screen.queryByRole('dialog', { name: 'editor' })).toBeNull()
  })

  it('pages months on desktop and opens a new event on a clicked day', () => {
    signedIn()
    const { desktop } = renderScreen()

    fireEvent.click(within(desktop).getByRole('button', { name: t.next }))
    expect(desktop).toHaveTextContent(
      `month desktop ${stepAnchor('month', TODAY, 1)}`,
    )
    fireEvent.click(within(desktop).getByRole('button', { name: t.previous }))
    fireEvent.click(within(desktop).getByRole('button', { name: t.today }))
    expect(desktop).toHaveTextContent(`month desktop ${TODAY}`)

    fireEvent.click(
      within(desktop).getByRole('button', { name: 'pick day desktop' }),
    )
    expect(screen.getByRole('dialog', { name: 'editor' })).toHaveTextContent(
      'editing new on 2026-12-20',
    )
    fireEvent.click(screen.getByRole('button', { name: 'close editor' }))
    fireEvent.click(within(desktop).getByRole('button', { name: t.newEvent }))
    expect(screen.getByRole('dialog', { name: 'editor' })).toBeVisible()
  })

  it('opens and closes Find time where smart scheduling is included', () => {
    signedIn()
    const { mobile, desktop } = renderScreen()

    for (const tree of [mobile, desktop]) {
      fireEvent.click(
        within(tree).getByRole('button', { name: t.findTime.title }),
      )
      fireEvent.click(screen.getByRole('button', { name: 'close find time' }))
    }

    expect(screen.queryByRole('button', { name: 'close find time' })).toBeNull()
  })

  it('hides Find time and bookings for an account without them', () => {
    signedIn(['calendarSync'], { calendar: true })
    renderScreen()

    expect(screen.queryByRole('button', { name: t.findTime.title })).toBeNull()
    expect(useBookings).toHaveBeenCalledWith(expect.anything(), false)
    expect(screen.getByText('connections true false')).toBeVisible()
  })

  it('shows a booked event, edits it, and deletes a plain one straight away', () => {
    signedIn(ALL, { calendar: true, booking: true }, '')
    const { mobile } = renderScreen()

    expect(useBookings).toHaveBeenCalledWith(expect.anything(), true)
    fireEvent.click(within(mobile).getByRole('button', { name: 'open plain' }))
    expect(screen.getByRole('dialog', { name: 'detail' })).toHaveTextContent(
      'e1 booked true in Europe/Lisbon',
    )
    fireEvent.click(screen.getByRole('button', { name: 'edit detail' }))
    expect(screen.queryByRole('dialog', { name: 'detail' })).toBeNull()
    expect(screen.getByRole('dialog', { name: 'editor' })).toHaveTextContent(
      `editing e1 on ${TODAY}`,
    )
    fireEvent.click(screen.getByRole('button', { name: 'close editor' }))

    fireEvent.click(within(mobile).getByRole('button', { name: 'open plain' }))
    fireEvent.click(screen.getByRole('button', { name: 'delete detail' }))
    expect(remove.mutate).toHaveBeenCalledWith('e1')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('sends a recurring delete to the editor for the scope choice, and closes the sheet', () => {
    signedIn()
    const { mobile } = renderScreen()

    fireEvent.click(within(mobile).getByRole('button', { name: 'open series' }))
    expect(screen.getByRole('dialog', { name: 'detail' })).toHaveTextContent(
      's1 booked false in UTC',
    )
    fireEvent.click(screen.getByRole('button', { name: 'delete detail' }))
    expect(remove.mutate).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'editor' })).toHaveTextContent(
      'editing s1',
    )

    fireEvent.click(within(mobile).getByRole('button', { name: 'open series' }))
    fireEvent.click(screen.getByRole('button', { name: 'close detail' }))
    expect(screen.queryByRole('dialog', { name: 'detail' })).toBeNull()
  })
})
