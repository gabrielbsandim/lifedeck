import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { COMPANY_EMAIL, COMPANY_NAME, SITE_NAME } from '@/lib/site'
import { SiteFooter } from '@/components/site-footer'

const t = getMessages('en').footer

describe('SiteFooter', () => {
  function renderFooter() {
    render(
      <MessagesProvider locale="en" messages={getMessages('en')}>
        <SiteFooter />
      </MessagesProvider>,
    )
  }

  it('shows the company identity and a mail link', () => {
    renderFooter()

    expect(screen.getByText(SITE_NAME)).toBeInTheDocument()
    expect(screen.getByText(COMPANY_NAME)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: COMPANY_EMAIL })).toHaveAttribute(
      'href',
      `mailto:${COMPANY_EMAIL}`,
    )
  })

  it('links to the legal pages', () => {
    renderFooter()

    expect(screen.getByRole('link', { name: t.terms })).toHaveAttribute(
      'href',
      '/terms',
    )
    expect(screen.getByRole('link', { name: t.privacy })).toHaveAttribute(
      'href',
      '/privacy',
    )
    expect(screen.getByRole('link', { name: t.support })).toHaveAttribute(
      'href',
      '/support',
    )
  })

  it('prints the current year in the rights line', () => {
    renderFooter()

    const year = String(new Date().getFullYear())
    expect(
      screen.getByText(t.rights.replace('{year}', year)),
    ).toBeInTheDocument()
  })
})
