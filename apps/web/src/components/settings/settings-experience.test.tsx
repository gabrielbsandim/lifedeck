import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { SessionUser } from '@/lib/api/use-session'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import {
  SettingsExperience,
  availableSections,
} from '@/components/settings/settings-experience'

const useSession = vi.fn()
const push = vi.fn()

vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/components/auth-dialog', () => ({
  AuthDialog: (props: { open: boolean; onClose: () => void }) =>
    props.open ? (
      <button type="button" onClick={props.onClose}>
        close auth
      </button>
    ) : null,
}))
vi.mock('@/components/settings/settings-sections', () => {
  const signOut = (props: { onSignedOut: () => void }) => (
    <button type="button" onClick={props.onSignedOut}>
      account body
    </button>
  )
  return {
    ProfileSection: () => <p>profile body</p>,
    ConnectionsSection: () => <p>connections body</p>,
    PreferencesSection: () => <p>preferences body</p>,
    SecuritySection: () => <p>security body</p>,
    PlanSection: () => <p>plan body</p>,
    AccountSection: signOut,
  }
})

const en = getMessages('en')
const s = en.settings

const FULL = {
  displayName: 'ana lima',
  email: 'ana@example.com',
  isGuest: false,
  isEmailVerified: true,
  hasPassword: true,
  plan: 'pro',
  features: { calendar: true, whatsapp: false, billing: true, booking: true },
} as unknown as SessionUser

const BARE = {
  ...FULL,
  isEmailVerified: false,
  hasPassword: false,
  plan: undefined,
  features: undefined,
} as unknown as SessionUser

function renderAs(user: SessionUser | undefined) {
  useSession.mockReturnValue({ data: user })
  const view = render(
    <MessagesProvider locale="en" messages={en}>
      <SettingsExperience />
    </MessagesProvider>,
  )
  const desktop = view.container.querySelector('.lg\\:block') as HTMLElement
  const mobile = view.container.querySelector('.lg\\:hidden') as HTMLElement
  return { ...view, desktop, mobile }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('availableSections', () => {
  it('lists every section a full account has, in order', () => {
    expect(availableSections(FULL, en).map(section => section.key)).toEqual([
      'profile',
      'connections',
      'preferences',
      'security',
      'plan',
      'account',
    ])
  })

  it('drops what an account without features or a password cannot use', () => {
    expect(availableSections(BARE, en).map(section => section.key)).toEqual([
      'profile',
      'preferences',
      'account',
    ])
    expect(
      availableSections(
        { ...BARE, features: { whatsapp: true } } as unknown as SessionUser,
        en,
      ).map(section => section.key),
    ).toContain('connections')
  })
})

describe('SettingsExperience', () => {
  it('renders nothing before the session loads', () => {
    const { container } = renderAs(undefined)

    expect(container).toBeEmptyDOMElement()
  })

  it.each([
    ['a guest', { ...FULL, isGuest: true }],
    ['an account without an email', { ...FULL, email: null }],
  ])('asks %s to create an account', (_, user) => {
    renderAs(user as unknown as SessionUser)

    fireEvent.click(screen.getByRole('button', { name: en.auth.createAccount }))
    fireEvent.click(screen.getByRole('button', { name: 'close auth' }))

    expect(screen.queryByRole('button', { name: 'close auth' })).toBeNull()
    expect(screen.getByText(en.auth.createAccountSubtitle)).toBeVisible()
  })

  it('switches sections from the desktop nav and teases the paid plan', () => {
    const { desktop } = renderAs(FULL)

    expect(within(desktop).getByText('profile body')).toBeVisible()
    expect(
      within(desktop).getByRole('button', { name: s.profile }),
    ).toHaveAttribute('aria-current', 'true')
    fireEvent.click(within(desktop).getByRole('button', { name: s.security }))

    expect(within(desktop).getByText('security body')).toBeVisible()
    expect(within(desktop).getByText(s.teaserPaid)).toBeVisible()
  })

  it('teases the plans to a free account on desktop and on the hub', () => {
    const { desktop, mobile } = renderAs({
      ...FULL,
      plan: 'free',
    } as SessionUser)

    expect(within(desktop).getByText(s.teaserFree)).toBeVisible()
    expect(
      within(mobile).getByRole('link', {
        name: new RegExp(en.billing.seePlans),
      }),
    ).toHaveAttribute('href', '/settings/billing')
  })

  it('drills into a section from the hub and comes back', () => {
    const { mobile } = renderAs(FULL)

    expect(within(mobile).getByText(en.auth.verified)).toBeVisible()
    expect(within(mobile).getByText('AN')).toBeVisible()
    fireEvent.click(within(mobile).getByRole('button', { name: /Preferences/ }))
    expect(within(mobile).getByText('preferences body')).toBeVisible()

    fireEvent.click(within(mobile).getByRole('button', { name: en.auth.close }))
    fireEvent.click(within(mobile).getByRole('button', { name: /ana lima/ }))
    expect(within(mobile).getByText('profile body')).toBeVisible()
  })

  it('opens the plan from the hub card of a paid account', () => {
    const { mobile } = renderAs(FULL)

    fireEvent.click(
      within(mobile).getByRole('button', { name: new RegExp(s.teaserPaid) }),
    )

    expect(within(mobile).getByText('plan body')).toBeVisible()
  })

  it('links the tools the account has and sends a signed out user home', () => {
    const { mobile } = renderAs(FULL)

    for (const [label, href] of [
      [en.nav.calendar, '/calendar'],
      [en.nav.booking, '/booking'],
      [en.nav.analytics, '/analytics'],
      [en.recurring.manage, '/recurring'],
      [en.habits.manage, '/habits'],
      [en.nav.developers, '/developers'],
    ] as const) {
      expect(within(mobile).getByRole('link', { name: label })).toHaveAttribute(
        'href',
        href,
      )
    }

    fireEvent.click(within(mobile).getByRole('button', { name: s.account }))
    fireEvent.click(
      within(mobile).getByRole('button', { name: 'account body' }),
    )
    expect(push).toHaveBeenCalledWith('/')
  })

  it('leaves out the plan card and the gated tools for a bare account', () => {
    const { mobile } = renderAs(BARE)

    expect(within(mobile).queryByText(s.teaserFree)).toBeNull()
    expect(within(mobile).queryByText(s.teaserPaid)).toBeNull()
    expect(
      within(mobile).queryByRole('link', { name: en.nav.calendar }),
    ).toBeNull()
    expect(
      within(mobile).queryByRole('link', { name: en.nav.booking }),
    ).toBeNull()
    expect(within(mobile).queryByText(en.auth.verified)).toBeNull()
  })
})
