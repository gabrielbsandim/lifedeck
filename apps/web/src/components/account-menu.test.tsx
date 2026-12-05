import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { SessionUser } from '@/lib/api/use-session'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { AccountMenu } from '@/components/account-menu'

const useSession = vi.fn()
vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('@/components/auth-dialog', () => ({
  AuthDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? (
      <div>
        <p>auth dialog</p>
        <button type="button" onClick={onClose}>
          close dialog
        </button>
      </div>
    ) : null,
}))

const t = getMessages('en')

function user(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: 'u1',
    displayName: 'Gabriel',
    email: 'gabriel@example.com',
    isGuest: false,
    isEmailVerified: true,
    avatarUrl: null,
    ...overrides,
  } as SessionUser
}

function renderMenu() {
  return render(
    <MessagesProvider locale="en" messages={t}>
      <AccountMenu />
    </MessagesProvider>,
  )
}

describe('AccountMenu', () => {
  beforeEach(() => {
    useSession.mockReset()
  })

  it('renders nothing without a session', () => {
    useSession.mockReturnValue({ data: null })

    const { container } = renderMenu()

    expect(container).toBeEmptyDOMElement()
  })

  it('links a registered user to settings with the verified badge', () => {
    useSession.mockReturnValue({ data: user() })

    const { container } = renderMenu()

    expect(screen.getByRole('link', { name: /Gabriel/ })).toHaveAttribute(
      'href',
      '/settings',
    )
    expect(container.querySelector('.bg-success')).not.toBeNull()
  })

  it('warns when the email is not verified', () => {
    useSession.mockReturnValue({ data: user({ isEmailVerified: false }) })

    const { container } = renderMenu()

    expect(container.querySelector('.bg-warning')).not.toBeNull()
    expect(container.querySelector('.bg-success')).toBeNull()
  })

  it('offers account creation to a guest and opens the auth dialog', () => {
    useSession.mockReturnValue({
      data: user({ isGuest: true, email: null }),
    })

    renderMenu()
    fireEvent.click(screen.getByRole('button', { name: t.auth.createAccount }))

    expect(screen.getByText('auth dialog')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'close dialog' }))

    expect(screen.queryByText('auth dialog')).not.toBeInTheDocument()
  })

  it('treats a signed-in user without an email as a guest', () => {
    useSession.mockReturnValue({ data: user({ email: null }) })

    renderMenu()

    expect(
      screen.getByRole('button', { name: t.auth.createAccount }),
    ).toBeInTheDocument()
  })
})
