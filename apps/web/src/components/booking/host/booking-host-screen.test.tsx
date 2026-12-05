import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { BookingHostScreen } from '@/components/booking/host/booking-host-screen'

const useSession = vi.fn()
const useBookingSetup = vi.fn()
const useBookingTrial = vi.fn()
const startTrial = { mutate: vi.fn(), isPending: false, isError: false }

vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('@/lib/api/use-booking', () => ({
  useBookingSetup: (enabled: boolean) => useBookingSetup(enabled),
  useBookingTrial: () => useBookingTrial(),
  useStartBookingTrial: () => startTrial,
}))
vi.mock('@/components/booking/host/setup-wizard', () => ({
  SetupWizard: (props: {
    defaultName: string
    origin: string
    onBusy: (busy: boolean) => void
  }) => (
    <div>
      <p>wizard for {props.defaultName || 'nobody'}</p>
      <p>origin {props.origin}</p>
      <button type="button" onClick={() => props.onBusy(true)}>
        go busy
      </button>
    </div>
  ),
}))
vi.mock('@/components/booking/host/link-card', () => ({
  LinkCard: (props: { page: { slug: string }; origin: string }) => (
    <p>
      link card {props.page.slug} {props.origin}
    </p>
  ),
}))
vi.mock('@/components/booking/host/bookings-panel', () => ({
  BookingsPanel: (props: { timeZone: string; services: unknown[] }) => (
    <p>
      bookings panel {props.timeZone} {props.services.length}
    </p>
  ),
}))
vi.mock('@/components/booking/host/services-panel', () => ({
  ServicesPanel: () => <p>services panel</p>,
}))
vi.mock('@/components/booking/host/hours-panel', () => ({
  HoursPanel: (props: { timeZone: string }) => (
    <p>hours panel {props.timeZone}</p>
  ),
}))
vi.mock('@/components/booking/host/clients-panel', () => ({
  ClientsPanel: () => <p>clients panel</p>,
}))
vi.mock('@/components/booking/host/page-panel', () => ({
  PagePanel: () => <p>page panel</p>,
}))

const en = getMessages('en')
const t = en.bookingHost

const PAGE = {
  id: 'p-1',
  slug: 'ana',
  displayName: 'Ana',
  headline: null,
  timezone: 'America/Sao_Paulo',
  locale: 'en',
  cancelNoticeMin: 60,
  active: true,
}

function session(extra: object = {}) {
  useSession.mockReturnValue({
    isPending: false,
    data: {
      displayName: 'Ana Souza',
      features: { booking: true },
      entitlements: ['booking'],
      ...extra,
    },
  })
}

function setup(data: object | undefined, isError = false) {
  useBookingSetup.mockReturnValue({ data, isError })
}

function trial(data: object | undefined) {
  useBookingTrial.mockReturnValue({ data })
}

function renderScreen() {
  render(
    <MessagesProvider locale="en" messages={en}>
      <BookingHostScreen />
    </MessagesProvider>,
  )
}

describe('BookingHostScreen', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    startTrial.isPending = false
    startTrial.isError = false
    session()
    setup({ page: PAGE, services: [{}, {}] })
    trial({ available: false, active: false, endsAt: null })
  })

  describe('gates', () => {
    it('shows a placeholder while the session loads', () => {
      useSession.mockReturnValue({ isPending: true, data: undefined })

      renderScreen()

      expect(screen.queryByText(t.title)).not.toBeInTheDocument()
    })

    it('renders nothing when the feature is off', () => {
      session({ features: { booking: false } })

      const { container } = render(
        <MessagesProvider locale="en" messages={en}>
          <BookingHostScreen />
        </MessagesProvider>,
      )

      expect(container).toBeEmptyDOMElement()
    })

    it('renders nothing when the session has no features at all', () => {
      session({ features: undefined, entitlements: undefined })

      const { container } = render(
        <MessagesProvider locale="en" messages={en}>
          <BookingHostScreen />
        </MessagesProvider>,
      )

      expect(container).toBeEmptyDOMElement()
    })

    it('does not load the setup until the plan includes booking', () => {
      session({ entitlements: [] })

      renderScreen()

      expect(useBookingSetup).toHaveBeenCalledWith(false)
    })

    it('loads the setup for an entitled account', () => {
      renderScreen()

      expect(useBookingSetup).toHaveBeenCalledWith(true)
    })
  })

  describe('upsell', () => {
    beforeEach(() => {
      session({ entitlements: [] })
    })

    it('pitches the plan and links to billing', () => {
      renderScreen()

      expect(
        screen.getByRole('heading', { name: t.upsellTitle }),
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: t.upsellCta })).toHaveAttribute(
        'href',
        '/settings/billing',
      )
      expect(
        screen.queryByRole('button', { name: t.trialCta }),
      ).not.toBeInTheDocument()
    })

    it('offers the free trial and starts it', () => {
      trial({ available: true, active: false, endsAt: null })
      renderScreen()

      fireEvent.click(screen.getByRole('button', { name: t.trialCta }))

      expect(startTrial.mutate).toHaveBeenCalledTimes(1)
    })

    it('says so when the trial could not start', () => {
      trial({ available: true, active: false, endsAt: null })
      startTrial.isError = true

      renderScreen()

      expect(screen.getByRole('alert')).toHaveTextContent(t.failed)
    })

    it('disables the trial button while it starts', () => {
      trial({ available: true, active: false, endsAt: null })
      startTrial.isPending = true

      renderScreen()

      expect(screen.getByRole('button', { name: t.trialCta })).toBeDisabled()
    })

    it('says the trial has ended instead of offering it again', () => {
      trial({
        available: false,
        active: false,
        endsAt: '2030-01-01T00:00:00.000Z',
      })

      renderScreen()

      expect(screen.getByText(t.trialEnded)).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: t.trialCta }),
      ).not.toBeInTheDocument()
    })

    it('shows no trial controls before the trial status loads', () => {
      trial(undefined)

      renderScreen()

      expect(screen.queryByText(t.trialEnded)).not.toBeInTheDocument()
    })
  })

  describe('loading the setup', () => {
    it('shows an error card when the setup fails', () => {
      setup(undefined, true)

      renderScreen()

      expect(screen.getByRole('alert')).toHaveTextContent(t.failed)
    })

    it('shows a placeholder until the setup arrives', () => {
      setup(undefined)

      renderScreen()

      expect(screen.queryByText(t.title)).not.toBeInTheDocument()
      expect(screen.queryByText(/wizard for/)).not.toBeInTheDocument()
    })
  })

  describe('first time setup', () => {
    it('runs the wizard with the account name when there is no page yet', () => {
      setup({ page: null, services: [] })

      renderScreen()

      expect(screen.getByText('wizard for Ana Souza')).toBeInTheDocument()
      expect(
        screen.getByText(`origin ${window.location.origin}`),
      ).toBeInTheDocument()
    })

    it('starts the wizard with no name when the account has none', () => {
      session({ displayName: undefined })
      setup({ page: null, services: [] })

      renderScreen()

      expect(screen.getByText('wizard for nobody')).toBeInTheDocument()
    })

    it('keeps the wizard up while its last write lands', () => {
      setup({ page: null, services: [] })
      renderScreen()
      fireEvent.click(screen.getByRole('button', { name: 'go busy' }))

      expect(screen.getByText('wizard for Ana Souza')).toBeInTheDocument()
    })
  })

  describe('the host dashboard', () => {
    it('shows the title, the link card and the bookings tab first', () => {
      renderScreen()

      expect(screen.getByRole('heading', { name: t.title })).toBeInTheDocument()
      expect(screen.getByText(t.subtitle)).toBeInTheDocument()
      expect(
        screen.getByText(`link card ana ${window.location.origin}`),
      ).toBeInTheDocument()
      expect(
        screen.getByText('bookings panel America/Sao_Paulo 2'),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('tab', { name: t.tabs.bookings }),
      ).toHaveAttribute('aria-selected', 'true')
    })

    it.each([
      ['services', 'services panel'],
      ['hours', 'hours panel America/Sao_Paulo'],
      ['clients', 'clients panel'],
      ['page', 'page panel'],
    ] as const)('switches to the %s tab', (name, text) => {
      renderScreen()

      fireEvent.click(screen.getByRole('tab', { name: t.tabs[name] }))

      expect(screen.getByText(text)).toBeInTheDocument()
      expect(screen.queryByText(/bookings panel/)).not.toBeInTheDocument()
    })

    it('reminds the host when the trial ends', () => {
      trial({
        available: false,
        active: true,
        endsAt: '2030-06-15T12:00:00.000Z',
      })

      renderScreen()

      expect(
        screen.getByText(t.trialActive.replace('{date}', 'June 15')),
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: t.upsellCta })).toHaveAttribute(
        'href',
        '/settings/billing',
      )
    })

    it('shows no banner when no trial is running', () => {
      renderScreen()

      expect(
        screen.queryByRole('link', { name: t.upsellCta }),
      ).not.toBeInTheDocument()
    })
  })
})
