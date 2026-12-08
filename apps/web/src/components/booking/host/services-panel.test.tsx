import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type {
  BookingServiceInput,
  BookingServiceView,
} from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { ServicesPanel } from '@/components/booking/host/services-panel'

const mutation = () => ({
  mutate: vi.fn(),
  reset: vi.fn(),
  isPending: false,
  error: null as unknown,
  variables: undefined as unknown,
})
const hooks = {
  create: mutation(),
  update: mutation(),
  archive: mutation(),
  reorder: mutation(),
}
const INPUT: BookingServiceInput = {
  name: 'Typed',
  description: null,
  durationMin: 30,
  location: { kind: 'phone', url: null, address: null },
  priceLabel: null,
  requiresApproval: false,
  allowRecurring: false,
  minNoticeMin: 120,
  bufferAfterMin: 0,
}

vi.mock('@/lib/api/use-booking', () => ({
  useCreateBookingService: () => hooks.create,
  useUpdateBookingService: () => hooks.update,
  useArchiveBookingService: () => hooks.archive,
  useReorderBookingServices: () => hooks.reorder,
}))
vi.mock('@/components/booking/host/video-calls-card', () => ({
  VideoCallsCard: () => <p>video calls card</p>,
}))
vi.mock('@/components/booking/host/service-form', () => ({
  ServiceForm: (props: {
    service?: BookingServiceView
    pending: boolean
    error: string | null
    onSubmit: (input: BookingServiceInput) => void
    onCancel?: () => void
  }) => (
    <div>
      <p>form for {props.service?.name ?? 'new'}</p>
      <p>pending {String(props.pending)}</p>
      <p>error {props.error ?? 'none'}</p>
      <button type="button" onClick={() => props.onSubmit(INPUT)}>
        submit form
      </button>
      <button type="button" onClick={props.onCancel}>
        cancel form
      </button>
    </div>
  ),
}))

const en = getMessages('en')
const t = en.bookingHost

const service = (
  id: string,
  name: string,
  position: number,
  extra: Partial<BookingServiceView> = {},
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
  allowRecurring: false,
  active: true,
  position,
  ...extra,
})

const A = service('a', 'Alpha', 0, { requiresApproval: true })
const B = service('b', 'Beta', 1)
const C = service('c', 'Gamma', 2)

function renderPanel(services: BookingServiceView[]) {
  render(
    <MessagesProvider locale="en" messages={en}>
      <ServicesPanel services={services} />
    </MessagesProvider>,
  )
}

describe('ServicesPanel', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    for (const hook of Object.values(hooks)) {
      hook.isPending = false
      hook.error = null
      hook.variables = undefined
    }
  })

  it('invites the host to add a first service', () => {
    renderPanel([])

    expect(screen.getByText(t.services.empty)).toBeInTheDocument()
    expect(screen.getByText('video calls card')).toBeInTheDocument()
  })

  it('lists active services by position with their badges', () => {
    renderPanel([C, { ...B, active: false }, A])

    const headings = screen.getAllByRole('heading', { level: 3 })
    expect(headings.map(heading => heading.textContent)).toEqual([
      'Alpha',
      'Gamma',
    ])
    expect(screen.getByText(en.booking.needsApproval)).toBeInTheDocument()
    expect(screen.getAllByText(en.booking.places.phone)).toHaveLength(2)
  })

  it('calls a service without a name a meeting, in the list and the editor', () => {
    renderPanel([{ ...A, name: null }])

    expect(
      screen.getByRole('heading', { level: 3, name: t.services.unnamed }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: `${t.services.moveUp} ${t.services.unnamed}`,
      }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t.edit }))
    expect(
      screen.getByRole('dialog', { name: t.services.unnamed }),
    ).toBeInTheDocument()
  })

  it('moves a service up and down by swapping ids', () => {
    renderPanel([A, B, C])

    fireEvent.click(
      screen.getByRole('button', { name: `${t.services.moveUp} Beta` }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: `${t.services.moveDown} Beta` }),
    )

    expect(hooks.reorder.mutate.mock.calls).toEqual([
      [['b', 'a', 'c']],
      [['a', 'c', 'b']],
    ])
  })

  it('cannot move the first up or the last down', () => {
    renderPanel([A, B])

    expect(
      screen.getByRole('button', { name: `${t.services.moveUp} Alpha` }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: `${t.services.moveDown} Beta` }),
    ).toBeDisabled()
  })

  it('archives a service and locks only its button while pending', () => {
    hooks.archive.isPending = true
    hooks.archive.variables = 'a'
    renderPanel([A, B])

    const [first, second] = screen.getAllByRole('button', {
      name: t.services.archive,
    })
    expect(first).toBeDisabled()
    expect(second).toBeEnabled()
    fireEvent.click(second!)
    expect(hooks.archive.mutate).toHaveBeenCalledWith('b')
  })

  it('creates a service from the add dialog and closes it on success', () => {
    hooks.create.mutate.mockImplementation((_input, options) =>
      options.onSuccess(),
    )
    renderPanel([A])

    fireEvent.click(screen.getByRole('button', { name: t.services.add }))
    const dialog = within(screen.getByRole('dialog', { name: t.services.add }))
    expect(dialog.getByText('form for new')).toBeInTheDocument()
    fireEvent.click(dialog.getByRole('button', { name: 'submit form' }))

    expect(hooks.create.mutate.mock.calls[0]![0]).toBe(INPUT)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(hooks.create.reset).toHaveBeenCalled()
    expect(hooks.update.reset).toHaveBeenCalled()
  })

  it('updates the service being edited', () => {
    hooks.update.mutate.mockImplementation((_input, options) =>
      options.onSuccess(),
    )
    renderPanel([A])

    fireEvent.click(screen.getByRole('button', { name: t.edit }))
    expect(screen.getByRole('dialog', { name: 'Alpha' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'submit form' }))

    expect(hooks.update.mutate.mock.calls[0]![0]).toEqual({
      id: 'a',
      input: INPUT,
    })
    expect(hooks.create.mutate).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('passes the saving state and the server error to the form', () => {
    hooks.update.isPending = true
    hooks.create.error = new Error('Name taken')
    renderPanel([A])

    fireEvent.click(screen.getByRole('button', { name: t.services.add }))

    expect(screen.getByText('pending true')).toBeInTheDocument()
    expect(screen.getByText('error Name taken')).toBeInTheDocument()
  })

  it('closes the dialog from the form cancel button', () => {
    renderPanel([A])
    fireEvent.click(screen.getByRole('button', { name: t.services.add }))

    fireEvent.click(screen.getByRole('button', { name: 'cancel form' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
