import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type {
  BookableSlotView,
  ManagedBookingView as ManagedView,
} from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { ManagedBookingView } from '@/components/booking/managed-booking-view'
import { formatSlotMoment } from '@/lib/booking/slot-days'

const useManagedBooking = vi.fn()
const useViewerTimeZone = vi.fn()
const setTimeZone = vi.fn()
const cancel = { mutate: vi.fn(), isPending: false, isError: false }
const reschedule = { mutate: vi.fn(), isPending: false, isError: false }

vi.mock('@/lib/api/use-public-booking', () => ({
  useManagedBooking: () => useManagedBooking(),
  useCancelManagedBooking: () => cancel,
  useRescheduleManagedBooking: () => reschedule,
}))
vi.mock('@/lib/booking/use-viewer-time-zone', () => ({
  useViewerTimeZone: (preferred?: string | null) =>
    useViewerTimeZone(preferred),
}))
vi.mock('@/components/booking/slot-picker', () => ({
  SlotPicker: (props: {
    slug: string
    selected: string | null
    onSelect: (slot: BookableSlotView) => void
    onTimeZoneChange: (zone: string) => void
  }) => (
    <div>
      <p>picker for {props.slug}</p>
      <p>selected {props.selected ?? 'none'}</p>
      <button type="button" onClick={() => props.onSelect(NEW_SLOT)}>
        choose new slot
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

const NEW_SLOT: BookableSlotView = {
  startsAt: '2030-03-11T10:00:00.000Z',
  endsAt: '2030-03-11T11:00:00.000Z',
}

const VIEW: ManagedView = {
  status: 'confirmed',
  startsAt: '2030-03-04T10:00:00.000Z',
  endsAt: '2030-03-04T11:00:00.000Z',
  serviceId: 'svc-1',
  serviceName: 'First session',
  durationMin: 50,
  hostName: 'Ana Souza',
  slug: 'ana',
  pageTimezone: 'UTC',
  clientName: 'Bia',
  clientTimezone: 'UTC',
  location: { kind: 'in-person' },
  canChange: true,
  seriesSessions: 0,
}

function show(view: Partial<ManagedView> = {}) {
  useManagedBooking.mockReturnValue({
    isPending: false,
    isError: false,
    data: { ...VIEW, ...view },
  })
}

function renderView() {
  render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <ManagedBookingView token="tok" />
    </MessagesProvider>,
  )
}

describe('ManagedBookingView', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    useViewerTimeZone.mockReturnValue(['UTC', setTimeZone])
    cancel.isPending = false
    cancel.isError = false
    reschedule.isPending = false
    reschedule.isError = false
  })

  describe('loading and errors', () => {
    it('shows only the shell while the booking loads', () => {
      useManagedBooking.mockReturnValue({ isPending: true })

      renderView()

      expect(screen.getByText(t.poweredBy)).toBeInTheDocument()
      expect(screen.queryByText(t.manageTitle)).not.toBeInTheDocument()
    })

    it('waits for the viewer zone too', () => {
      show()
      useViewerTimeZone.mockReturnValue([null, setTimeZone])

      renderView()

      expect(screen.queryByText(t.manageTitle)).not.toBeInTheDocument()
    })

    it('says the link is invalid when the booking is not found', () => {
      useManagedBooking.mockReturnValue({ isPending: false, isError: true })

      renderView()

      expect(screen.getByRole('alert')).toHaveTextContent(t.linkInvalid)
    })

    it('prefers the zone the client booked in', () => {
      show({ clientTimezone: 'America/Sao_Paulo' })

      renderView()

      expect(useViewerTimeZone).toHaveBeenCalledWith('America/Sao_Paulo')
    })
  })

  describe('the booking summary', () => {
    it('shows what was booked, its status, length, place and time', () => {
      show()

      renderView()

      expect(
        screen.getByRole('heading', { name: 'First session with Ana Souza' }),
      ).toBeInTheDocument()
      expect(screen.getByText(t.status.confirmed)).toBeInTheDocument()
      expect(
        screen.getByText(t.minutes.replace('{n}', '50')),
      ).toBeInTheDocument()
      expect(screen.getByText(t.places['in-person'])).toBeInTheDocument()
      expect(
        screen.getByText(formatSlotMoment(VIEW.startsAt, 'en', 'UTC')),
      ).toBeInTheDocument()
      expect(screen.queryByText(/weekly series/)).not.toBeInTheDocument()
    })

    it('calls a service without a name a meeting', () => {
      show({ serviceName: null })

      renderView()

      expect(
        screen.getByRole('heading', { name: 'Meeting with Ana Souza' }),
      ).toBeInTheDocument()
    })

    it('mentions the series when the booking belongs to one', () => {
      show({ seriesSessions: 3 })

      renderView()

      expect(
        screen.getByText(t.series.manageInfo.replace('{n}', '3')),
      ).toBeInTheDocument()
    })

    it('tells the client to contact the host when it can no longer change', () => {
      show({ canChange: false })

      renderView()

      expect(
        screen.getByText(t.tooLate.replace('{name}', 'Ana Souza')),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: t.reschedule }),
      ).not.toBeInTheDocument()
    })

    it('does not say too late for a booking that is already cancelled', () => {
      show({ canChange: false, status: 'cancelled' })

      renderView()

      expect(screen.getByText(t.status.cancelled)).toBeInTheDocument()
      expect(
        screen.queryByText(/can no longer be changed/),
      ).not.toBeInTheDocument()
    })
  })

  describe('cancelling', () => {
    function openCancel() {
      fireEvent.click(screen.getByRole('button', { name: t.cancel }))
    }

    it('sends the trimmed reason and confirms the change', () => {
      show()
      cancel.mutate.mockImplementation((_input, options) => options.onSuccess())
      renderView()
      openCancel()
      fireEvent.change(screen.getByLabelText(t.cancelReason), {
        target: { value: '  sick  ' },
      })

      fireEvent.click(screen.getByRole('button', { name: t.cancelConfirm }))

      expect(cancel.mutate.mock.calls[0]![0]).toEqual({
        reason: 'sick',
        scope: 'one',
      })
      expect(screen.getByText(t.changed)).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: t.reschedule }),
      ).toBeInTheDocument()
    })

    it('sends no reason when the field is blank', () => {
      show()
      renderView()
      openCancel()

      fireEvent.click(screen.getByRole('button', { name: t.cancelConfirm }))

      expect(cancel.mutate.mock.calls[0]![0]).toEqual({
        reason: null,
        scope: 'one',
      })
    })

    it('cancels the whole series when asked to', () => {
      show({ seriesSessions: 3 })
      renderView()
      openCancel()
      fireEvent.click(screen.getByLabelText(t.series.cancelAll))

      fireEvent.click(screen.getByRole('button', { name: t.cancelConfirm }))

      expect(cancel.mutate.mock.calls[0]![0].scope).toBe('series')
    })

    it('offers no series option for a single booking', () => {
      show()
      renderView()
      openCancel()

      expect(
        screen.queryByLabelText(t.series.cancelAll),
      ).not.toBeInTheDocument()
    })

    it('goes back to the summary when the client keeps the booking', () => {
      show()
      renderView()
      openCancel()

      fireEvent.click(screen.getByRole('button', { name: t.keep }))

      expect(
        screen.getByRole('button', { name: t.reschedule }),
      ).toBeInTheDocument()
    })

    it('shows a failure when the cancellation did not go through', () => {
      show()
      cancel.isError = true

      renderView()

      expect(screen.getByRole('alert')).toHaveTextContent(t.failed)
    })
  })

  describe('rescheduling', () => {
    function openReschedule() {
      fireEvent.click(screen.getByRole('button', { name: t.reschedule }))
    }

    it('keeps the confirm button disabled until a time is picked', () => {
      show()
      renderView()

      openReschedule()

      expect(screen.getByText('picker for ana')).toBeInTheDocument()
      expect(screen.getByText('selected none')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: t.reschedule })).toBeDisabled()
    })

    it('lets the client change the zone from the picker', () => {
      show()
      renderView()
      openReschedule()

      fireEvent.click(screen.getByRole('button', { name: 'change zone' }))

      expect(setTimeZone).toHaveBeenCalledWith('Asia/Tokyo')
    })

    it('moves the booking to the picked time', () => {
      show()
      reschedule.mutate.mockImplementation((_input, options) =>
        options.onSuccess(),
      )
      renderView()
      openReschedule()
      fireEvent.click(screen.getByRole('button', { name: 'choose new slot' }))

      const label = t.rescheduleConfirm.replace(
        '{time}',
        formatSlotMoment(NEW_SLOT.startsAt, 'en', 'UTC'),
      )
      fireEvent.click(screen.getByRole('button', { name: label }))

      expect(reschedule.mutate.mock.calls[0]![0]).toEqual({
        startsAt: NEW_SLOT.startsAt,
      })
      expect(screen.getByText(t.changed)).toBeInTheDocument()
      expect(screen.queryByText('picker for ana')).not.toBeInTheDocument()
    })

    it('goes back to the summary on keep', () => {
      show()
      renderView()
      openReschedule()

      fireEvent.click(screen.getByRole('button', { name: t.keep }))

      expect(screen.queryByText('picker for ana')).not.toBeInTheDocument()
    })

    it('shows a failure when the move did not go through', () => {
      show()
      reschedule.isError = true

      renderView()

      expect(screen.getByRole('alert')).toHaveTextContent(t.failed)
    })
  })
})
