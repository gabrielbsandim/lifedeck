import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { ApiError } from '@lifedeck/client'
import type {
  BookableSlotView,
  BookingRequestResult,
  PublicBookingPageView,
  SeriesPreviewView,
} from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { BookingFlow } from '@/components/booking/booking-flow'
import { formatSlotMoment } from '@/lib/booking/slot-days'
import { weekdayOptions } from '@lifedeck/client'

const useViewerTimeZone = vi.fn()
const setTimeZone = vi.fn()
const request = { mutate: vi.fn(), isPending: false }
const plan = { mutate: vi.fn(), isPending: false }

vi.mock('@/lib/booking/use-viewer-time-zone', () => ({
  useViewerTimeZone: () => useViewerTimeZone(),
}))
vi.mock('@/lib/api/use-public-booking', () => ({
  useRequestBooking: () => request,
  usePreviewPublicSeries: () => plan,
}))
vi.mock('@/components/booking/slot-picker', () => ({
  SlotPicker: (props: {
    onSelect: (slot: BookableSlotView) => void
    onTimeZoneChange: (zone: string) => void
    timeZone: string
  }) => (
    <div>
      <p>picker in {props.timeZone}</p>
      <button type="button" onClick={() => props.onSelect(SLOT)}>
        choose slot
      </button>
      <button
        type="button"
        onClick={() => props.onTimeZoneChange('Asia/Tokyo')}
      >
        change zone
      </button>
    </div>
  ),
}))

const t = getMessages('en').booking

const SLOT: BookableSlotView = {
  startsAt: '2030-03-04T10:00:00.000Z',
  endsAt: '2030-03-04T11:00:00.000Z',
}

type Service = PublicBookingPageView['services'][number]

const SERVICE: Service = {
  id: 'svc-1',
  name: 'First session',
  description: null,
  durationMin: 50,
  locationKind: 'online-zoom',
  priceLabel: 'R$ 120',
  requiresApproval: false,
  allowRecurring: false,
}

const PAGE: PublicBookingPageView = {
  slug: 'ana',
  displayName: 'Ana Souza',
  headline: null,
  timezone: 'UTC',
  locale: 'en',
  services: [SERVICE, { ...SERVICE, id: 'svc-2', name: 'Follow-up' }],
}

const RESULT: BookingRequestResult = {
  bookingId: 'b-1',
  status: 'confirmed',
  startsAt: SLOT.startsAt,
  endsAt: SLOT.endsAt,
  manageToken: 'tok-123',
  sessions: 1,
}

function renderFlow(service: Partial<Service> = {}, page = PAGE) {
  render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <BookingFlow page={page} service={{ ...SERVICE, ...service }} />
    </MessagesProvider>,
  )
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function openForm(service: Partial<Service> = {}) {
  renderFlow(service)
  fireEvent.click(screen.getByRole('button', { name: 'choose slot' }))
}

function submitForm() {
  fireEvent.submit(
    screen.getByRole('button', { name: /^(Book|Send request)$/ }),
  )
}

function succeedWith(result: BookingRequestResult) {
  request.mutate.mockImplementation((_input, options) =>
    options.onSuccess(result),
  )
}

function failWith(error: Error) {
  request.mutate.mockImplementation((_input, options) => options.onError(error))
}

describe('BookingFlow', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    useViewerTimeZone.mockReturnValue(['UTC', setTimeZone])
    request.isPending = false
    plan.isPending = false
  })

  describe('choosing a time', () => {
    it('shows the service, its price and where to go back', () => {
      renderFlow()

      expect(
        screen.getByRole('heading', { name: 'Ana Souza' }),
      ).toBeInTheDocument()
      expect(screen.getByText('First session')).toBeInTheDocument()
      expect(screen.getByText('R$ 120')).toBeInTheDocument()
      expect(screen.getByText(t.places['online-zoom'])).toBeInTheDocument()
      expect(
        screen.getByText(t.minutes.replace('{n}', '50')),
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: t.back })).toHaveAttribute(
        'href',
        '/b/ana',
      )
    })

    it('has nowhere to go back to when the page offers one service', () => {
      renderFlow({}, { ...PAGE, services: [SERVICE] })

      expect(
        screen.queryByRole('link', { name: t.back }),
      ).not.toBeInTheDocument()
    })

    it('calls a service without a name a meeting, up to the confirmation', () => {
      succeedWith(RESULT)
      openForm({ name: null })
      expect(
        screen.getByRole('heading', { name: t.meeting }),
      ).toBeInTheDocument()
      fill(t.name, 'Bia')
      fill(t.email, 'bia@example.com')

      submitForm()

      expect(screen.getByRole('status')).toHaveTextContent(
        'Meeting with Ana Souza',
      )
    })

    it('hides the price badge when the service has none', () => {
      renderFlow({ priceLabel: null })

      expect(screen.queryByText('R$ 120')).not.toBeInTheDocument()
    })

    it('waits for the viewer zone before offering times', () => {
      useViewerTimeZone.mockReturnValue([null, setTimeZone])

      renderFlow()

      expect(screen.queryByText(/picker in/)).not.toBeInTheDocument()
    })

    it('offers the picker in the viewer zone and lets them change it', () => {
      renderFlow()

      expect(screen.getByText('picker in UTC')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'change zone' }))
      expect(setTimeZone).toHaveBeenCalledWith('Asia/Tokyo')
    })
  })

  describe('the details form', () => {
    it('shows the chosen moment and returns to the picker on back', () => {
      openForm()

      expect(
        screen.getByText(formatSlotMoment(SLOT.startsAt, 'en', 'UTC')),
      ).toBeInTheDocument()
      expect(screen.getByText(t.yourDetails)).toBeInTheDocument()

      fireEvent.click(screen.getAllByRole('button', { name: t.back })[0]!)

      expect(screen.getByText('picker in UTC')).toBeInTheDocument()
    })

    it('offers a request button when the host approves each booking', () => {
      openForm({ requiresApproval: true })

      expect(
        screen.getByRole('button', { name: t.request }),
      ).toBeInTheDocument()
    })

    it('sends the trimmed details and shows the confirmation', () => {
      succeedWith(RESULT)
      openForm()
      fill(t.name, '  Bia  ')
      fill(t.email, ' bia@example.com ')
      fill(t.phone, '+5511999990000')
      fill(t.subject, ' Mentoring ')
      fill(t.note, 'Hello')

      submitForm()

      expect(request.mutate.mock.calls[0]![0]).toEqual({
        serviceId: 'svc-1',
        startsAt: SLOT.startsAt,
        name: 'Bia',
        email: 'bia@example.com',
        phone: '+5511999990000',
        subject: 'Mentoring',
        note: 'Hello',
        timezone: 'UTC',
        website: '',
        repeat: undefined,
      })
      expect(
        screen.getByRole('heading', { name: t.confirmedTitle }),
      ).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent(
        'First session with Ana Souza',
      )
      expect(screen.getByRole('status')).toHaveTextContent(
        t.confirmedBody.replace('{email}', 'bia@example.com'),
      )
      expect(screen.getByRole('link', { name: t.manage })).toHaveAttribute(
        'href',
        '/b/manage/tok-123',
      )
      expect(screen.queryByText(/sessions booked/)).not.toBeInTheDocument()
    })

    it('sends empty optional fields as null and passes the honeypot along', () => {
      succeedWith(RESULT)
      openForm()
      fill(t.name, 'Bia')
      fill(t.email, 'bia@example.com')
      fill(t.honeypot, 'spam')

      submitForm()

      expect(request.mutate.mock.calls[0]![0]).toMatchObject({
        phone: null,
        subject: null,
        note: null,
        website: 'spam',
      })
    })

    it('tells the client a pending request waits for the host', () => {
      succeedWith({ ...RESULT, status: 'pending' })
      openForm({ requiresApproval: true })
      fill(t.name, 'Bia')
      fill(t.email, 'bia@example.com')

      submitForm()

      expect(
        screen.getByRole('heading', { name: t.pendingTitle }),
      ).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent(
        t.pendingBody
          .replace('{name}', 'Ana Souza')
          .replace('{email}', 'bia@example.com'),
      )
    })

    it('counts the sessions of a booked series', () => {
      succeedWith({ ...RESULT, sessions: 4 })
      openForm()
      fill(t.name, 'Bia')
      fill(t.email, 'bia@example.com')

      submitForm()

      expect(
        screen.getByText(t.series.bookedCount.replace('{n}', '4')),
      ).toBeInTheDocument()
    })

    it('puts the client back on the picker when the time was taken', () => {
      failWith(new ApiError(409, 'SLOT_TAKEN', 'taken'))
      openForm()
      fill(t.name, 'Bia')
      fill(t.email, 'bia@example.com')

      submitForm()

      expect(screen.getByRole('alert')).toHaveTextContent(t.slotTaken)
      expect(screen.getByText('picker in UTC')).toBeInTheDocument()
    })

    it('keeps the form and says it failed on any other error', () => {
      failWith(new Error('boom'))
      openForm()
      fill(t.name, 'Bia')
      fill(t.email, 'bia@example.com')

      submitForm()

      expect(screen.getByRole('alert')).toHaveTextContent(t.failed)
      expect(screen.getByLabelText(t.name)).toHaveValue('Bia')
    })
  })

  describe('weekly series', () => {
    const preview = (open: boolean[]): SeriesPreviewView => ({
      occurrences: open.map((isOpen, index) => ({
        startsAt: `2030-03-${String(4 + index * 7).padStart(2, '0')}T10:00:00.000Z`,
        endsAt: `2030-03-${String(4 + index * 7).padStart(2, '0')}T11:00:00.000Z`,
        open: isOpen,
      })),
    })

    function tickRepeat() {
      fireEvent.click(screen.getByLabelText(new RegExp(t.series.repeat)))
    }

    it('offers the repeat option only when the service allows it', () => {
      openForm()

      expect(
        screen.queryByLabelText(new RegExp(t.series.repeat)),
      ).not.toBeInTheDocument()
    })

    it('reveals the weekday fields once repeat is ticked and hides them when unticked', () => {
      openForm({ allowRecurring: true })
      expect(screen.queryByText(t.series.weekdays)).not.toBeInTheDocument()

      tickRepeat()

      expect(screen.getByText(t.series.weekdays)).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: t.series.checkDates }),
      ).toBeInTheDocument()

      tickRepeat()

      expect(screen.queryByText(t.series.weekdays)).not.toBeInTheDocument()
    })

    it('locks the weekday of the first session', () => {
      openForm({ allowRecurring: true })
      tickRepeat()

      const monday = weekdayOptions('en').find(day => day.value === 1)!
      expect(screen.getByLabelText(monday.label)).toBeDisabled()
    })

    it('previews the dates and confirms they are all free', () => {
      plan.mutate.mockImplementation((_input, options) =>
        options.onSuccess(preview([true, true, true])),
      )
      openForm({ allowRecurring: true })
      tickRepeat()

      fireEvent.click(screen.getByRole('button', { name: t.series.checkDates }))

      expect(plan.mutate.mock.calls[0]![0]).toEqual({
        serviceId: 'svc-1',
        startsAt: SLOT.startsAt,
        repeat: { weekdays: [1], count: 4 },
      })
      expect(screen.getAllByRole('listitem')).toHaveLength(3)
      expect(
        screen.getByText(t.series.allFree.replace('{n}', '3')),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: t.series.checkDates }),
      ).not.toBeInTheDocument()
    })

    it('warns when some dates are taken', () => {
      plan.mutate.mockImplementation((_input, options) =>
        options.onSuccess(preview([true, false])),
      )
      openForm({ allowRecurring: true })
      tickRepeat()

      fireEvent.click(screen.getByRole('button', { name: t.series.checkDates }))

      expect(screen.getByText(t.series.someTaken)).toBeInTheDocument()
    })

    it('drops the preview when the weekdays change', () => {
      plan.mutate.mockImplementation((_input, options) =>
        options.onSuccess(preview([true, true])),
      )
      openForm({ allowRecurring: true })
      tickRepeat()
      fireEvent.click(screen.getByRole('button', { name: t.series.checkDates }))

      fireEvent.change(screen.getByLabelText(t.series.count), {
        target: { value: '6' },
      })

      expect(screen.queryAllByRole('listitem')).toHaveLength(0)
      expect(
        screen.getByRole('button', { name: t.series.checkDates }),
      ).toBeInTheDocument()
    })

    it('says it failed when the preview cannot be loaded', () => {
      plan.mutate.mockImplementation((_input, options) => options.onError())
      openForm({ allowRecurring: true })
      tickRepeat()

      fireEvent.click(screen.getByRole('button', { name: t.series.checkDates }))

      expect(screen.getByRole('alert')).toHaveTextContent(t.failed)
    })

    it('books the whole series with the repeat rule', () => {
      succeedWith({ ...RESULT, sessions: 4 })
      openForm({ allowRecurring: true })
      tickRepeat()
      fill(t.name, 'Bia')
      fill(t.email, 'bia@example.com')

      submitForm()

      expect(request.mutate.mock.calls[0]![0].repeat).toEqual({
        weekdays: [1],
        count: 4,
      })
    })

    it('explains that some dates are taken when a series cannot be booked', () => {
      failWith(new ApiError(409, 'SLOT_TAKEN', 'taken'))
      openForm({ allowRecurring: true })
      tickRepeat()
      fill(t.name, 'Bia')
      fill(t.email, 'bia@example.com')

      submitForm()

      expect(screen.getByRole('alert')).toHaveTextContent(t.series.someTaken)
    })
  })
})
