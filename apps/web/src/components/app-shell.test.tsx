import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AppShell } from '@/components/app-shell'

vi.mock('@/components/app-sidebar', () => ({
  AppSidebar: () => <p>sidebar</p>,
}))
vi.mock('@/components/mobile-tab-bar', () => ({
  MobileTabBar: () => <p>tab bar</p>,
}))
vi.mock('@/components/require-auth', () => ({
  RequireAuth: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="guard">{children}</div>
  ),
}))

describe('AppShell', () => {
  it('wraps the page in the guard between the sidebar and the tab bar', () => {
    render(
      <AppShell>
        <p>page body</p>
      </AppShell>,
    )

    expect(screen.getByText('sidebar')).toBeInTheDocument()
    expect(screen.getByText('tab bar')).toBeInTheDocument()
    expect(screen.getByTestId('guard')).toContainElement(
      screen.getByText('page body'),
    )
  })

  it('uses the narrow column by default', () => {
    render(
      <AppShell>
        <p>page body</p>
      </AppShell>,
    )

    expect(screen.getByRole('main')).toHaveClass('max-w-2xl')
  })

  it('widens the column when asked', () => {
    render(
      <AppShell wide>
        <p>page body</p>
      </AppShell>,
    )

    expect(screen.getByRole('main')).toHaveClass('max-w-5xl')
  })
})
