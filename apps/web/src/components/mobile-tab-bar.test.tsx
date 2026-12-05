import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { MobileTabBar } from '@/components/mobile-tab-bar'

const usePathname = vi.fn()
vi.mock('next/navigation', () => ({ usePathname: () => usePathname() }))

const nav = getMessages('en').nav

function renderBar(pathname: string) {
  usePathname.mockReturnValue(pathname)
  render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <MobileTabBar />
    </MessagesProvider>,
  )
}

describe('MobileTabBar', () => {
  beforeEach(() => {
    usePathname.mockReset()
  })

  it('links every tab to its page', () => {
    renderBar('/')

    const bar = screen.getByRole('navigation', { name: nav.menu })
    const hrefs = Array.from(bar.querySelectorAll('a')).map(link =>
      link.getAttribute('href'),
    )
    expect(hrefs).toEqual(['/', '/lists', '/generate', '/habits', '/settings'])
  })

  it('marks Today as the current page on the home route', () => {
    renderBar('/')

    expect(screen.getByRole('link', { name: nav.today })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: nav.lists })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('marks Habits as current under a habits path', () => {
    renderBar('/habits')

    expect(screen.getByRole('link', { name: nav.habits })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('marks the assistant tab as current on the generate page', () => {
    renderBar('/generate')

    expect(screen.getByRole('link', { name: nav.generate })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('lights Profile for a tool reached from it', () => {
    renderBar('/analytics')

    expect(screen.getByRole('link', { name: nav.profile })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('marks no tab on an unknown route', () => {
    renderBar('/nowhere')

    const current = screen
      .getAllByRole('link')
      .filter(link => link.hasAttribute('aria-current'))
    expect(current).toHaveLength(0)
  })
})
