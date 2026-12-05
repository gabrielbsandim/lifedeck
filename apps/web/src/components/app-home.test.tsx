import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { AppHome } from '@/components/app-home'

const replace = vi.fn()
const useSession = vi.fn()
const useSyncTimezone = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }))
vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('@/lib/api/use-account', () => ({
  useSyncTimezone: (user: unknown) => useSyncTimezone(user),
}))
vi.mock('@/lib/api/dates', () => ({ todayIso: () => '2026-12-05' }))
vi.mock('@/components/onboarding-card', () => ({
  OnboardingCard: () => <p>onboarding card</p>,
}))
vi.mock('@/components/whats-new-card', () => ({
  WhatsNewCard: () => <p>whats new</p>,
}))
vi.mock('@/components/site-footer', () => ({
  SiteFooter: () => <p>site footer</p>,
}))
vi.mock('@/components/onboarding-modal', () => ({
  OnboardingModal: () => <p>onboarding modal</p>,
}))
vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="shell">{children}</div>
  ),
}))
vi.mock('@/components/daily-board', () => ({
  DailyBoard: ({
    date,
    onDateChange,
  }: {
    date: string
    onDateChange: (value: string) => void
  }) => (
    <button type="button" onClick={() => onDateChange('2026-12-06')}>
      board {date}
    </button>
  ),
}))

function setSearch(search: string) {
  window.history.replaceState(null, '', `/${search}`)
}

describe('AppHome', () => {
  beforeEach(() => {
    setSearch('')
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  it('shows a skeleton while the session loads', () => {
    useSession.mockReturnValue({ isPending: true, data: undefined })

    const { container } = render(<AppHome />)

    expect(container.querySelector('main')).not.toBeNull()
    expect(screen.queryByText('onboarding card')).not.toBeInTheDocument()
    expect(screen.queryByTestId('shell')).not.toBeInTheDocument()
  })

  it('welcomes a signed-out visitor with the card and the footer', () => {
    useSession.mockReturnValue({ isPending: false, data: null })

    render(<AppHome />)

    expect(screen.getByText('onboarding card')).toBeInTheDocument()
    expect(screen.getByText('whats new')).toBeInTheDocument()
    expect(screen.getByText('site footer')).toBeInTheDocument()
    expect(replace).not.toHaveBeenCalled()
  })

  it('does not redirect a signed-out visitor even with returnTo', () => {
    setSearch('?returnTo=%2Flists')
    useSession.mockReturnValue({ isPending: false, data: null })

    render(<AppHome />)

    expect(replace).not.toHaveBeenCalled()
  })

  it('shows today board inside the shell for a signed-in user', () => {
    const user = { id: 'u1' }
    useSession.mockReturnValue({ isPending: false, data: user })

    render(<AppHome />)

    expect(screen.getByTestId('shell')).toBeInTheDocument()
    expect(screen.getByText('onboarding modal')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'board 2026-12-05' }),
    ).toBeInTheDocument()
    expect(useSyncTimezone).toHaveBeenCalledWith(user)
    expect(replace).not.toHaveBeenCalled()
  })

  it('lets the board change the selected date', async () => {
    useSession.mockReturnValue({ isPending: false, data: { id: 'u1' } })

    render(<AppHome />)
    fireEvent.click(screen.getByRole('button', { name: 'board 2026-12-05' }))

    expect(
      await screen.findByRole('button', { name: 'board 2026-12-06' }),
    ).toBeInTheDocument()
  })

  it('sends a signed-in user back to the page they asked for', () => {
    setSearch('?returnTo=%2Flists')
    useSession.mockReturnValue({ isPending: false, data: { id: 'u1' } })

    render(<AppHome />)

    expect(replace).toHaveBeenCalledWith('/lists')
  })
})
