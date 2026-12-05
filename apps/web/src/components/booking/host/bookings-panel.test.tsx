import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { BookingView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { BookingsPanel } from '@/components/booking/host/bookings-panel'
import { formatSlotMoment } from '@/lib/booking/slot-days'

const useBookings = vi.fn()
const action = {
  mutate: vi.fn(),
  reset: vi.fn(),
  isPending: false,
  error: null as unknown,
  variables: undefined as { id: string } | undefined,
}

vi.mock('@/lib/api/use-booking', () => ({
  useBookings: (query: unknown) => useBookings(query),
  useBookingAction: () => action,
}))
vi.mock('@/components/booking/host/new-booking-dialog', () => ({
  NewBookingDialog: () => <p>new booking dialog</p>,
}))

const en = getMessages('en')
const t = en.bookingHost
const b = t.bookings

const HOUR = 3_600_000
const iso = (offsetHours: number) =>
  new Date(Date.now() + offsetHours * HOUR).toISOString()

function booking(id: string, extra: Partial<BookingView> = {}): BookingView {
  return {
    id,
    serviceId: 'svc',
    serviceName: 'Consult',
    client: {
      id: 'c',
      name: 'Bia',
      email: 'bia@example.com',
      phone: null,
      notes: null,
      createdAt: iso(-100),
    },
    startsAt: iso(24),
    endsAt: iso(25),
    status: 'confirmed',
    source: 'public',
    calendarEventId: null,
    meetingUrl: null,
    seriesId: null,
    clientTimezone: null,
    note: null,
    cancelReason: null,
    createdAt: iso(-1),
    ...extra,
  }
}

function load(data: BookingView[] | undefined) {
  useBookings.mockReturnValue({ isPending: data === undefined, data })
}

function renderPanel() {
  render(
    <MessagesProvider locale="en" messages={en}>
      <BookingsPanel timeZone="UTC" services={[]} />
    </MessagesProvider>,
  )
}

const tab = (name: RegExp | string) => screen.getByRole('tab', { name })

describe('BookingsPanel', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    action.isPending = false
    action.error = null
    action.variables = undefined
  })

  it('shows nothing but the loading state first', () => {
    load(undefined)

    renderPanel()

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('asks for a window around today', () => {
    load([])

    renderPanel()

    const { from, to } = useBookings.mock.calls[0]![0]
    expect(Date.parse(to) - Date.parse(from)).toBe(240 * 24 * HOUR)
  })

  it('opens on upcoming when nothing waits for approval and says when empty', () => {
    load([])

    renderPanel()

    expect(tab(b.upcoming)).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(b.empty)).toBeInTheDocument()
    expect(screen.getByText('new booking dialog')).toBeInTheDocument()
  })

  it('opens on the pending tab and counts the requests', () => {
    load([booking('p1', { status: 'pending' }), booking('u1')])

    renderPanel()

    expect(tab(`${b.pending} (1)`)).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('button', { name: b.confirm })).toHaveLength(1)
  })

  it('lets the host move between tabs', () => {
    load([
      booking('u1', { serviceName: 'Upcoming one' }),
      booking('h1', {
        status: 'completed',
        serviceName: 'History one',
        startsAt: iso(-48),
        endsAt: iso(-47),
      }),
    ])
    renderPanel()
    expect(screen.getByText(/Upcoming one/)).toBeInTheDocument()

    fireEvent.click(tab(b.past))

    expect(screen.getByText(/History one/)).toBeInTheDocument()
    expect(screen.queryByText(/Upcoming one/)).not.toBeInTheDocument()
  })

  describe('a booking card', () => {
    it('shows when, what, who and how it was booked', () => {
      const item = booking('u1', {
        client: { ...booking('x').client!, phone: '+5511999990000' },
        note: 'Bring documents',
        cancelReason: 'Moved to next week',
        seriesId: 'series-1',
      })
      load([item])

      renderPanel()

      expect(
        screen.getByText(formatSlotMoment(item.startsAt, 'en', 'UTC')),
      ).toBeInTheDocument()
      expect(screen.getByText('Consult · Bia')).toBeInTheDocument()
      expect(
        screen.getByText('bia@example.com · +5511999990000'),
      ).toBeInTheDocument()
      expect(screen.getByText(en.booking.status.confirmed)).toBeInTheDocument()
      expect(screen.getByText(b.seriesBadge)).toBeInTheDocument()
      expect(screen.getByText('Bring documents')).toBeInTheDocument()
      expect(screen.getByText('Moved to next week')).toBeInTheDocument()
      expect(screen.getByText(b.fromSource.public)).toBeInTheDocument()
    })

    it('copes with a booking that has no client or service name', () => {
      load([
        booking('u1', { client: null, serviceName: null, source: 'import' }),
      ])

      renderPanel()

      expect(screen.getByText('import')).toBeInTheDocument()
      expect(screen.queryByText(/bia@example.com/)).not.toBeInTheDocument()
    })
  })

  describe('approving', () => {
    it('confirms one session', () => {
      load([booking('p1', { status: 'pending' })])
      renderPanel()

      fireEvent.click(screen.getByRole('button', { name: b.confirm }))

      expect(action.mutate.mock.calls[0]![0]).toEqual({
        id: 'p1',
        action: { kind: 'confirm', scope: 'one' },
      })
    })

    it('confirms the whole series when the request belongs to one', () => {
      load([booking('p1', { status: 'pending', seriesId: 's' })])
      renderPanel()

      fireEvent.click(screen.getByRole('button', { name: b.confirm }))

      expect(action.mutate.mock.calls[0]![0].action.scope).toBe('series')
    })

    it('locks only the card being acted on', () => {
      action.isPending = true
      action.variables = { id: 'p1' }
      load([
        booking('p1', { status: 'pending' }),
        booking('p2', { status: 'pending' }),
      ])

      renderPanel()

      const [first, second] = screen.getAllByRole('button', { name: b.confirm })
      expect(first).toBeDisabled()
      expect(second).toBeEnabled()
    })

    it('declines with a trimmed message and closes the dialog', () => {
      action.mutate.mockImplementation((_input, options) => options.onSuccess())
      load([booking('p1', { status: 'pending' })])
      renderPanel()

      fireEvent.click(screen.getByRole('button', { name: b.decline }))
      expect(action.reset).toHaveBeenCalled()
      const dialog = within(screen.getByRole('dialog', { name: b.decline }))
      fireEvent.change(dialog.getByLabelText(b.reason), {
        target: { value: '  Fully booked ' },
      })
      fireEvent.click(dialog.getByRole('button', { name: b.decline }))

      expect(action.mutate.mock.calls[0]![0]).toEqual({
        id: 'p1',
        action: { kind: 'decline', reason: 'Fully booked', scope: 'one' },
      })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('declines without a message', () => {
      load([booking('p1', { status: 'pending' })])
      renderPanel()
      fireEvent.click(screen.getByRole('button', { name: b.decline }))

      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: b.decline,
        }),
      )

      expect(action.mutate.mock.calls[0]![0].action.reason).toBeNull()
    })

    it('can decline the following sessions of a series too', () => {
      load([booking('p1', { status: 'pending', seriesId: 's' })])
      renderPanel()
      fireEvent.click(screen.getByRole('button', { name: b.decline }))
      const dialog = within(screen.getByRole('dialog'))
      fireEvent.click(dialog.getByLabelText(b.wholeSeries))

      fireEvent.click(dialog.getByRole('button', { name: b.decline }))

      expect(action.mutate.mock.calls[0]![0].action.scope).toBe('series')
    })

    it('has no series option for a single request', () => {
      load([booking('p1', { status: 'pending' })])
      renderPanel()

      fireEvent.click(screen.getByRole('button', { name: b.decline }))

      expect(screen.queryByLabelText(b.wholeSeries)).not.toBeInTheDocument()
    })

    it('closes the dialog from cancel', () => {
      load([booking('p1', { status: 'pending' })])
      renderPanel()
      fireEvent.click(screen.getByRole('button', { name: b.decline }))

      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: t.cancel,
        }),
      )

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  describe('cancelling a confirmed booking', () => {
    it('asks for a reason and sends the cancellation', () => {
      load([booking('u1')])
      renderPanel()

      fireEvent.click(screen.getByRole('button', { name: b.cancel }))
      const dialog = within(screen.getByRole('dialog', { name: b.cancel }))
      fireEvent.click(dialog.getByRole('button', { name: b.cancel }))

      expect(action.mutate.mock.calls[0]![0]).toEqual({
        id: 'u1',
        action: { kind: 'cancel', reason: null, scope: 'one' },
      })
    })

    it('shows the server error inside the dialog and not behind it', () => {
      action.error = new Error('Already cancelled')
      load([booking('u1')])
      renderPanel()
      expect(screen.getAllByRole('alert')).toHaveLength(1)

      fireEvent.click(screen.getByRole('button', { name: b.cancel }))

      expect(
        within(screen.getByRole('dialog')).getByRole('alert'),
      ).toHaveTextContent('Already cancelled')
      expect(screen.getAllByRole('alert')).toHaveLength(1)
    })
  })

  describe('recording how a past booking went', () => {
    const past = () => booking('h1', { startsAt: iso(-48), endsAt: iso(-47) })

    it('offers the outcome instead of cancel', () => {
      load([past()])
      renderPanel()
      fireEvent.click(tab(b.past))

      expect(screen.getByText(b.outcomeAsk)).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: b.cancel }),
      ).not.toBeInTheDocument()
    })

    it('marks it as having taken place', () => {
      load([past()])
      renderPanel()
      fireEvent.click(tab(b.past))

      fireEvent.click(screen.getByRole('button', { name: b.completed }))

      expect(action.mutate.mock.calls[0]![0]).toEqual({
        id: 'h1',
        action: { kind: 'outcome', outcome: 'completed' },
      })
    })

    it('marks it as a no show', () => {
      load([past()])
      renderPanel()
      fireEvent.click(tab(b.past))

      fireEvent.click(screen.getByRole('button', { name: b.noShow }))

      expect(action.mutate.mock.calls[0]![0].action).toEqual({
        kind: 'outcome',
        outcome: 'no_show',
      })
    })
  })
})
