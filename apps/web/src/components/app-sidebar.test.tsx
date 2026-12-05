import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { SessionUser } from '@/lib/api/use-session'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { AppSidebar } from '@/components/app-sidebar'

const usePathname = vi.fn()
const useSession = vi.fn()
vi.mock('next/navigation', () => ({ usePathname: () => usePathname() }))
vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('@/components/account-menu', () => ({
  AccountMenu: () => <p>account menu</p>,
}))

const messages = getMessages('en')

function renderSidebar(
  pathname: string,
  data: Partial<SessionUser> | null = {},
) {
  usePathname.mockReturnValue(pathname)
  useSession.mockReturnValue({ data })
  render(
    <MessagesProvider locale="en" messages={messages}>
      <AppSidebar />
    </MessagesProvider>,
  )
  return within(screen.getByRole('navigation'))
}

describe('AppSidebar', () => {
  beforeEach(() => {
    usePathname.mockReset()
    useSession.mockReset()
  })

  it('lists the always-on destinations and the account menu', () => {
    const nav = renderSidebar('/lists')

    const hrefs = nav.getAllByRole('link').map(l => l.getAttribute('href'))
    expect(hrefs).toEqual([
      '/',
      '/lists',
      '/analytics',
      '/generate',
      '/recurring',
      '/habits',
      '/developers',
    ])
    expect(screen.getByText('account menu')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: messages.app.name }),
    ).toHaveAttribute('href', '/')
  })

  it('marks only the current section', () => {
    const nav = renderSidebar('/lists/abc')

    expect(nav.getByRole('link', { name: messages.nav.lists })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      nav.getByRole('link', { name: messages.nav.today }),
    ).not.toHaveAttribute('aria-current')
  })

  it('marks Today only on the exact home path', () => {
    const nav = renderSidebar('/')

    expect(nav.getByRole('link', { name: messages.nav.today })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('shows Calendar only with the feature and the entitlement', () => {
    const nav = renderSidebar('/', {
      features: { calendar: true, whatsapp: false, billing: false },
      entitlements: ['calendarSync'],
    })

    expect(
      nav.getByRole('link', { name: messages.nav.calendar }),
    ).toHaveAttribute('href', '/calendar')
  })

  it('hides Calendar when the plan lacks the entitlement', () => {
    const nav = renderSidebar('/', {
      features: { calendar: true, whatsapp: false, billing: false },
      entitlements: [],
    })

    expect(
      nav.queryByRole('link', { name: messages.nav.calendar }),
    ).not.toBeInTheDocument()
  })

  it('hides Calendar when the feature is on but entitlements are unknown', () => {
    const nav = renderSidebar('/', {
      features: { calendar: true, whatsapp: false, billing: false },
    })

    expect(
      nav.queryByRole('link', { name: messages.nav.calendar }),
    ).not.toBeInTheDocument()
  })

  it('shows Booking when the feature is on', () => {
    const nav = renderSidebar('/', {
      features: {
        calendar: false,
        whatsapp: false,
        billing: false,
        booking: true,
      },
    })

    expect(
      nav.getByRole('link', { name: messages.nav.booking }),
    ).toHaveAttribute('href', '/booking')
  })

  it('still renders while the session is unresolved', () => {
    const nav = renderSidebar('/', null)

    expect(nav.getAllByRole('link')).toHaveLength(7)
  })
})
