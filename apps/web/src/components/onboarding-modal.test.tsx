import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { SessionUser } from '@/lib/api/use-session'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { OnboardingModal } from '@/components/onboarding-modal'

const useSession = vi.fn()
const useCalendarConnections = vi.fn()
const useWhatsappChannel = vi.fn()
vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('@/lib/api/use-calendar-connections', () => ({
  useCalendarConnections: (enabled: boolean) => useCalendarConnections(enabled),
}))
vi.mock('@/lib/api/use-pairing', () => ({
  useWhatsappChannel: (enabled: boolean) => useWhatsappChannel(enabled),
}))
vi.mock('@/components/connections/connections-panel', () => ({
  ConnectionsPanel: () => <p>connections panel</p>,
}))

const messages = getMessages('en')
const t = messages.getStarted
const DISMISS_KEY = 'ld:get-started-dismissed'

function user(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: 'u1',
    displayName: 'Gabriel',
    email: 'gabriel@example.com',
    isGuest: false,
    features: { calendar: false, whatsapp: true, billing: false },
    entitlements: [],
    ...overrides,
  } as SessionUser
}

function stubMatchMedia(matches: boolean) {
  const removeEventListener = vi.fn()
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches,
      addEventListener: vi.fn(),
      removeEventListener,
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }),
  )
  return removeEventListener
}

function renderModal() {
  return render(
    <MessagesProvider locale="en" messages={messages}>
      <OnboardingModal />
    </MessagesProvider>,
  )
}

describe('OnboardingModal', () => {
  beforeEach(() => {
    window.localStorage.clear()
    stubMatchMedia(true)
    useSession.mockReturnValue({ data: user() })
    useCalendarConnections.mockReturnValue({ data: [], isSuccess: true })
    useWhatsappChannel.mockReturnValue({
      data: { status: 'unlinked' },
      isSuccess: true,
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetAllMocks()
  })

  it('opens when WhatsApp is enabled but not linked', () => {
    renderModal()

    expect(screen.getByRole('dialog', { name: t.title })).toBeInTheDocument()
    expect(screen.getByText('connections panel')).toBeInTheDocument()
    expect(screen.getByText(t.subtitle)).toBeInTheDocument()
    expect(screen.getByText(t.settingsHint)).toBeInTheDocument()
  })

  it('stays closed once WhatsApp is linked', () => {
    useWhatsappChannel.mockReturnValue({
      data: { status: 'linked' },
      isSuccess: true,
    })

    renderModal()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stays closed for a guest', () => {
    useSession.mockReturnValue({ data: user({ isGuest: true, email: null }) })

    renderModal()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(useWhatsappChannel).toHaveBeenCalledWith(false)
    expect(useCalendarConnections).toHaveBeenCalledWith(false)
  })

  it('stays closed without a session', () => {
    useSession.mockReturnValue({ data: null })

    renderModal()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('waits for the status queries before deciding', () => {
    useWhatsappChannel.mockReturnValue({ data: undefined, isSuccess: false })

    renderModal()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens for an entitled user with no calendar connected', () => {
    useSession.mockReturnValue({
      data: user({
        features: { calendar: true, whatsapp: false, billing: false },
        entitlements: ['calendarSync'],
      }),
    })

    renderModal()

    expect(screen.getByRole('dialog', { name: t.title })).toBeInTheDocument()
  })

  it('does not nag an entitled user whose calendar is connected', () => {
    useSession.mockReturnValue({
      data: user({
        features: { calendar: true, whatsapp: false, billing: false },
        entitlements: ['calendarSync'],
      }),
    })
    useCalendarConnections.mockReturnValue({
      data: [{ id: 'c1' }],
      isSuccess: true,
    })

    renderModal()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('treats the calendar as an upsell for a free user', () => {
    useSession.mockReturnValue({
      data: user({
        features: { calendar: true, whatsapp: false, billing: false },
        entitlements: [],
      }),
    })

    renderModal()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('treats missing connection data as not connected', () => {
    useSession.mockReturnValue({
      data: user({
        features: { calendar: true, whatsapp: false, billing: false },
        entitlements: ['calendarSync'],
      }),
    })
    useCalendarConnections.mockReturnValue({ data: undefined, isSuccess: true })

    renderModal()

    expect(screen.getByRole('dialog', { name: t.title })).toBeInTheDocument()
  })

  it('dismisses with Later and remembers it', () => {
    renderModal()

    fireEvent.click(screen.getByRole('button', { name: t.later }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(window.localStorage.getItem(DISMISS_KEY)).toBe('1')
  })

  it('dismisses with Escape', () => {
    renderModal()

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stays closed when it was dismissed before', () => {
    window.localStorage.setItem(DISMISS_KEY, '1')

    renderModal()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stops listening to the viewport on unmount', () => {
    const removeEventListener = stubMatchMedia(false)

    renderModal().unmount()

    expect(removeEventListener).toHaveBeenCalledWith(
      'change',
      expect.any(Function),
    )
  })
})
