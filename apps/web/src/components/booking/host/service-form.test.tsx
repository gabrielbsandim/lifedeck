import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type {
  BookingServiceView,
  VideoConnectionView,
} from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { ServiceForm } from '@/components/booking/host/service-form'

const useVideoConnections = vi.fn()
const useCalendarConnections = vi.fn()

vi.mock('@/lib/api/use-video-connections', async original => ({
  ...(await original<object>()),
  useVideoConnections: () => useVideoConnections(),
}))
vi.mock('@/lib/api/use-calendar-connections', () => ({
  useCalendarConnections: () => useCalendarConnections(),
}))

const en = getMessages('en')
const t = en.bookingHost
const s = t.services

const calendar = (provider: string, isDefault = false) => ({
  id: provider,
  provider,
  isDefault,
  connectedAt: '2030-01-01T00:00:00.000Z',
})

const video = (
  provider: VideoConnectionView['provider'],
  available: boolean,
  linked = false,
): VideoConnectionView => ({
  provider,
  available,
  connection: linked
    ? { id: 'c', accountEmail: null, connectedAt: '2030-01-01T00:00:00.000Z' }
    : null,
})

const SERVICE: BookingServiceView = {
  id: 'svc-1',
  name: 'Consult',
  description: 'Long one',
  durationMin: 60,
  slotStepMin: 30,
  bufferBeforeMin: 0,
  bufferAfterMin: 10,
  minNoticeMin: 1440,
  maxHorizonDays: 60,
  maxPerDay: null,
  location: { kind: 'in-person', address: 'Rua A, 1' },
  priceLabel: 'R$ 200',
  requiresApproval: true,
  allowRecurring: true,
  active: true,
  position: 0,
}

function renderForm(props: Partial<Parameters<typeof ServiceForm>[0]> = {}) {
  const onSubmit = vi.fn()
  const onCancel = vi.fn()
  render(
    <MessagesProvider locale="en" messages={en}>
      <ServiceForm
        submitLabel="Save it"
        pending={false}
        error={null}
        onSubmit={onSubmit}
        onCancel={onCancel}
        {...props}
      />
    </MessagesProvider>,
  )
  return { onSubmit, onCancel }
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Save it' }))
}

describe('ServiceForm', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    useVideoConnections.mockReturnValue({ data: [] })
    useCalendarConnections.mockReturnValue({
      isPending: false,
      data: [calendar('google', true)],
    })
  })

  it('starts a new service with sensible defaults', () => {
    const { onSubmit } = renderForm()

    fireEvent.change(screen.getByLabelText(s.name), {
      target: { value: '  Intro call ' },
    })
    submit()

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Intro call',
      description: null,
      durationMin: 30,
      location: { kind: 'online-meet', url: null, address: null },
      priceLabel: null,
      requiresApproval: false,
      allowRecurring: false,
      minNoticeMin: 120,
      bufferAfterMin: 0,
    })
  })

  it('saves a service without a name', () => {
    const { onSubmit } = renderForm()

    submit()

    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ name: null })
  })

  it('fills the form from an existing service and saves edits', () => {
    const { onSubmit } = renderForm({ service: SERVICE })

    expect(screen.getByLabelText(s.name)).toHaveValue('Consult')
    expect(screen.getByLabelText(s.address)).toHaveValue('Rua A, 1')
    expect(screen.getByLabelText(new RegExp(`^${s.approval}`))).toBeChecked()
    expect(screen.getByLabelText(new RegExp(`^${s.recurring}`))).toBeChecked()
    fireEvent.change(screen.getByLabelText(s.description), {
      target: { value: 'Changed' },
    })
    fireEvent.change(screen.getByLabelText(s.duration), {
      target: { value: '90' },
    })
    fireEvent.change(screen.getByLabelText(s.minNotice), {
      target: { value: '60' },
    })
    fireEvent.change(screen.getByLabelText(s.bufferAfter), {
      target: { value: '15' },
    })
    fireEvent.change(screen.getByLabelText(s.price), {
      target: { value: '' },
    })
    fireEvent.click(screen.getByLabelText(new RegExp(`^${s.approval}`)))
    fireEvent.click(screen.getByLabelText(new RegExp(`^${s.recurring}`)))
    submit()

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Consult',
      description: 'Changed',
      durationMin: 90,
      location: { kind: 'in-person', url: null, address: 'Rua A, 1' },
      priceLabel: null,
      requiresApproval: false,
      allowRecurring: false,
      minNoticeMin: 60,
      bufferAfterMin: 15,
    })
  })

  it('writes notices as minutes below an hour and hours above', () => {
    renderForm()

    const labels = Array.from(
      screen.getByLabelText(s.minNotice).querySelectorAll('option'),
    ).map(option => option.textContent)
    expect(labels).toEqual([
      en.booking.minutes.replace('{n}', '0'),
      s.hours.replace('{n}', '1'),
      s.hours.replace('{n}', '2'),
      s.hours.replace('{n}', '4'),
      s.hours.replace('{n}', '12'),
      s.hours.replace('{n}', '24'),
      s.hours.replace('{n}', '48'),
    ])
  })

  it('asks for a meeting link when the place is an online link', () => {
    const { onSubmit } = renderForm()
    fireEvent.change(screen.getByLabelText(s.name), {
      target: { value: 'Call' },
    })
    fireEvent.change(screen.getByLabelText(s.location), {
      target: { value: 'online-link' },
    })

    fireEvent.change(screen.getByLabelText(s.url), {
      target: { value: ' https://meet.test/x ' },
    })
    submit()

    expect(onSubmit.mock.calls[0]![0].location).toEqual({
      kind: 'online-link',
      url: 'https://meet.test/x',
      address: null,
    })
    expect(screen.queryByLabelText(s.address)).not.toBeInTheDocument()
  })

  it('needs neither link nor address for a phone service', () => {
    const { onSubmit } = renderForm()
    fireEvent.change(screen.getByLabelText(s.name), {
      target: { value: 'Ring' },
    })
    fireEvent.change(screen.getByLabelText(s.location), {
      target: { value: 'phone' },
    })

    submit()

    expect(onSubmit.mock.calls[0]![0].location).toEqual({
      kind: 'phone',
      url: null,
      address: null,
    })
    expect(screen.queryByLabelText(s.url)).not.toBeInTheDocument()
  })

  it('offers Zoom only once its credentials exist and explains it', () => {
    useVideoConnections.mockReturnValue({
      data: [video('zoom', true), video('teams', false)],
    })
    renderForm()

    const kinds = Array.from(
      screen.getByLabelText(s.location).querySelectorAll('option'),
    ).map(option => option.value)
    expect(kinds).toEqual([
      'online-meet',
      'online-zoom',
      'online-link',
      'in-person',
      'phone',
    ])

    fireEvent.change(screen.getByLabelText(s.location), {
      target: { value: 'online-zoom' },
    })

    expect(screen.getByText(s.zoomHint)).toBeInTheDocument()
  })

  it('keeps the video kind a saved service already uses', () => {
    renderForm({
      service: { ...SERVICE, location: { kind: 'online-teams' } },
    })

    expect(screen.getByLabelText(s.location)).toHaveValue('online-teams')
    expect(screen.getByRole('status')).toHaveTextContent(
      s.videoUnavailable.replace('{provider}', 'Microsoft Teams'),
    )
  })

  describe('Google Meet readiness', () => {
    it('shows nothing while the calendars load', () => {
      useCalendarConnections.mockReturnValue({ isPending: true })

      renderForm()

      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('shows nothing when Google is the default calendar', () => {
      renderForm()

      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('asks to connect a calendar when there is none', () => {
      useCalendarConnections.mockReturnValue({ isPending: false, data: [] })

      renderForm()

      expect(screen.getByRole('status')).toHaveTextContent(s.meetNoCalendar)
      expect(screen.getByRole('link', { name: s.meetConnect })).toHaveAttribute(
        'href',
        '/calendar',
      )
      expect(
        screen.queryByRole('link', { name: s.meetApiConnect }),
      ).not.toBeInTheDocument()
    })

    it('asks to make Google the default when another calendar is', () => {
      useCalendarConnections.mockReturnValue({
        isPending: false,
        data: [calendar('apple', true), calendar('google')],
      })

      renderForm()

      expect(screen.getByRole('status')).toHaveTextContent(s.meetNotGoogle)
    })

    it('offers the direct Meet connection when it is available but not linked', () => {
      useCalendarConnections.mockReturnValue({ isPending: false, data: [] })
      useVideoConnections.mockReturnValue({ data: [video('meet', true)] })

      renderForm()

      expect(
        screen.getByRole('link', { name: s.meetApiConnect }),
      ).toHaveAttribute('href', '/api/v1/booking/video/meet/connect')
    })

    it('shows nothing when Meet is connected directly', () => {
      useCalendarConnections.mockReturnValue({ isPending: false, data: [] })
      useVideoConnections.mockReturnValue({ data: [video('meet', true, true)] })

      renderForm()

      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })
  })

  it('shows an error and disables the button while saving', () => {
    renderForm({ error: 'Name is required', pending: true })

    expect(screen.getByRole('alert')).toHaveTextContent('Name is required')
    expect(screen.getByRole('button', { name: 'Save it' })).toBeDisabled()
  })

  it('cancels when a cancel handler is given', () => {
    const { onCancel } = renderForm()

    fireEvent.click(screen.getByRole('button', { name: t.cancel }))

    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('has no cancel button without a handler', () => {
    renderForm({ onCancel: undefined })

    expect(
      screen.queryByRole('button', { name: t.cancel }),
    ).not.toBeInTheDocument()
  })
})
