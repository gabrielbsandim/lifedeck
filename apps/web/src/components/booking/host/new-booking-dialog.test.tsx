import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { startInstant, weekdayOptions } from '@lifedeck/client'
import type {
  BookingServiceView,
  SeriesPreviewView,
} from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { NewBookingDialog } from '@/components/booking/host/new-booking-dialog'

const useBookingClients = vi.fn()
const mutation = () => ({
  mutate: vi.fn(),
  isPending: false,
  error: null as unknown,
})
const hooks = { single: mutation(), series: mutation(), plan: mutation() }

vi.mock('@/lib/api/use-booking', () => ({
  useBookingClients: (search: string, enabled: boolean) =>
    useBookingClients(search, enabled),
  useCreateBookingForClient: () => hooks.single,
  useCreateBookingSeries: () => hooks.series,
  usePreviewBookingSeries: () => hooks.plan,
}))

const en = getMessages('en')
const t = en.bookingHost
const c = t.bookings.create

const service = (
  id: string,
  name: string,
  active = true,
): BookingServiceView => ({
  id,
  name,
  description: null,
  durationMin: 30,
  slotStepMin: 30,
  bufferBeforeMin: 0,
  bufferAfterMin: 0,
  minNoticeMin: 120,
  maxHorizonDays: 60,
  maxPerDay: null,
  location: { kind: 'phone' },
  priceLabel: null,
  requiresApproval: false,
  allowRecurring: true,
  active,
  position: 0,
})

const SERVICES = [
  service('s-old', 'Archived', false),
  service('s-1', 'Consult'),
  service('s-2', 'Follow up'),
]
const CLIENTS = [
  { id: 'c-1', name: 'Bia' },
  { id: 'c-2', name: 'Caio' },
]
const START = startInstant('2030-03-04', '10:00', 'UTC')!

function renderDialog(services: BookingServiceView[] = SERVICES) {
  render(
    <MessagesProvider locale="en" messages={en}>
      <NewBookingDialog services={services} timeZone="UTC" />
    </MessagesProvider>,
  )
}

function open() {
  fireEvent.click(screen.getByRole('button', { name: c.open }))
}

function setDate(value = '2030-03-04') {
  fireEvent.change(screen.getByLabelText(c.date), { target: { value } })
}

function tickRepeat() {
  fireEvent.click(screen.getByLabelText(c.repeat))
}

const PREVIEW: SeriesPreviewView = {
  occurrences: [
    { startsAt: START, endsAt: START, open: true },
    { startsAt: '2030-03-11T10:00:00.000Z', endsAt: START, open: false },
  ],
}

describe('NewBookingDialog', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    for (const hook of Object.values(hooks)) {
      hook.isPending = false
      hook.error = null
    }
    useBookingClients.mockReturnValue({ data: CLIENTS })
  })

  it('cannot open without an active service', () => {
    renderDialog([service('s-old', 'Archived', false)])

    expect(screen.getByRole('button', { name: c.open })).toBeDisabled()
  })

  it('only loads clients once the dialog is open', () => {
    renderDialog()
    expect(useBookingClients).toHaveBeenLastCalledWith('', false)

    open()

    expect(useBookingClients).toHaveBeenLastCalledWith('', true)
  })

  it('offers active services and the first client by default', () => {
    renderDialog()

    open()

    const dialog = within(screen.getByRole('dialog', { name: c.title }))
    expect(dialog.getByLabelText(c.client)).toHaveValue('c-1')
    expect(dialog.getByLabelText(c.service)).toHaveValue('s-1')
    expect(dialog.queryByText('Archived')).not.toBeInTheDocument()
    expect(dialog.getByLabelText(c.time)).toHaveValue('10:00')
    expect(dialog.getByRole('button', { name: c.book })).toBeDisabled()
  })

  it('lists a service without a name as a meeting', () => {
    renderDialog([{ ...SERVICES[1]!, name: null }])

    open()

    expect(
      screen.getByRole('option', { name: t.services.unnamed }),
    ).toBeInTheDocument()
  })

  it('tells the host to add a client first when there are none', () => {
    useBookingClients.mockReturnValue({ data: [] })
    renderDialog()

    open()

    expect(screen.getByText(c.noClients)).toBeInTheDocument()
    setDate()
    expect(screen.getByRole('button', { name: c.book })).toBeDisabled()
  })

  it('copes with clients that have not loaded', () => {
    useBookingClients.mockReturnValue({ data: undefined })
    renderDialog()

    open()

    expect(screen.queryByText(c.noClients)).not.toBeInTheDocument()
  })

  it('books one session for the chosen client, service and time', () => {
    hooks.single.mutate.mockImplementation((_input, options) =>
      options.onSuccess(),
    )
    renderDialog()
    open()
    fireEvent.change(screen.getByLabelText(c.client), {
      target: { value: 'c-2' },
    })
    fireEvent.change(screen.getByLabelText(c.service), {
      target: { value: 's-2' },
    })
    setDate()
    fireEvent.change(screen.getByLabelText(c.time), {
      target: { value: '14:30' },
    })
    fireEvent.click(screen.getByLabelText(c.anyTime))

    fireEvent.click(screen.getByRole('button', { name: c.book }))

    expect(hooks.single.mutate.mock.calls[0]![0]).toEqual({
      clientId: 'c-2',
      serviceId: 's-2',
      startsAt: startInstant('2030-03-04', '14:30', 'UTC'),
      overrideAvailability: true,
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the server error', () => {
    hooks.single.error = new Error('Time is outside your hours')
    renderDialog()
    open()

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Time is outside your hours',
    )
  })

  it('closes from cancel', () => {
    renderDialog()
    open()

    fireEvent.click(screen.getByRole('button', { name: t.cancel }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  describe('weekly series', () => {
    it('checks the dates before it offers to book', () => {
      hooks.plan.mutate.mockImplementation((_input, options) =>
        options.onSuccess(PREVIEW),
      )
      renderDialog()
      open()
      setDate()
      tickRepeat()
      expect(
        screen.queryByRole('button', { name: c.book }),
      ).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: c.checkDates }))

      expect(hooks.plan.mutate.mock.calls[0]![0]).toEqual({
        serviceId: 's-1',
        startsAt: START,
        repeat: { weekdays: [1], count: 8 },
        overrideAvailability: false,
      })
      expect(screen.getAllByRole('listitem')).toHaveLength(2)
      expect(
        screen.getByText(new RegExp(`\\(${c.taken}\\)`)),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: c.book })).toBeEnabled()
    })

    it('locks the weekday of the first session and only needs a date to check', () => {
      renderDialog()
      open()
      tickRepeat()

      const monday = weekdayOptions('en').find(day => day.value === 1)!
      expect(screen.getByLabelText(monday.label)).not.toBeDisabled()
      expect(screen.getByRole('button', { name: c.checkDates })).toBeDisabled()

      setDate()

      expect(screen.getByLabelText(monday.label)).toBeDisabled()
      expect(screen.getByRole('button', { name: c.checkDates })).toBeEnabled()
    })

    it('drops the preview when anything changes', () => {
      hooks.plan.mutate.mockImplementation((_input, options) =>
        options.onSuccess(PREVIEW),
      )
      renderDialog()
      open()
      setDate()
      tickRepeat()
      fireEvent.click(screen.getByRole('button', { name: c.checkDates }))

      fireEvent.change(screen.getByLabelText(c.count), {
        target: { value: '5' },
      })

      expect(screen.queryAllByRole('listitem')).toHaveLength(0)
      expect(
        screen.getByRole('button', { name: c.checkDates }),
      ).toBeInTheDocument()
    })

    it('books the series and reports what was skipped', () => {
      hooks.plan.mutate.mockImplementation((_input, options) =>
        options.onSuccess(PREVIEW),
      )
      hooks.series.mutate.mockImplementation((_input, options) =>
        options.onSuccess({ booked: [{}, {}, {}], skipped: ['x'] }),
      )
      renderDialog()
      open()
      setDate()
      tickRepeat()
      fireEvent.click(screen.getByRole('button', { name: c.checkDates }))

      fireEvent.click(screen.getByRole('button', { name: c.book }))

      expect(hooks.series.mutate.mock.calls[0]![0]).toMatchObject({
        clientId: 'c-1',
        serviceId: 's-1',
        startsAt: START,
      })
      expect(screen.getByRole('status')).toHaveTextContent(
        `${c.booked.replace('{n}', '3')} ${c.skipped.replace('{n}', '1')}`,
      )

      fireEvent.click(screen.getByRole('button', { name: c.done }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('reports a series with nothing skipped', () => {
      hooks.plan.mutate.mockImplementation((_input, options) =>
        options.onSuccess(PREVIEW),
      )
      hooks.series.mutate.mockImplementation((_input, options) =>
        options.onSuccess({ booked: [{}, {}], skipped: [] }),
      )
      renderDialog()
      open()
      setDate()
      tickRepeat()
      fireEvent.click(screen.getByRole('button', { name: c.checkDates }))

      fireEvent.click(screen.getByRole('button', { name: c.book }))

      expect(screen.getByRole('status')).toHaveTextContent(
        c.booked.replace('{n}', '2'),
      )
      expect(screen.getByRole('status')).not.toHaveTextContent('skipped')
    })
  })
})
