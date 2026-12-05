import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { LegalScreen } from '@/components/legal/legal-screen'

const messages = getMessages('en')

function withMessages(node: React.ReactNode) {
  return render(
    <MessagesProvider locale="en" messages={messages}>
      {node}
    </MessagesProvider>,
  )
}

describe('LegalScreen', () => {
  it('shows the chosen document under its last update', () => {
    withMessages(<LegalScreen doc="terms" />)

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: messages.legal.terms.title,
      }),
    ).toBeVisible()
    expect(screen.getByText(messages.legal.updatedAt)).toBeVisible()
    expect(screen.getByRole('link', { name: /Back to app/ })).toHaveAttribute(
      'href',
      '/',
    )
  })
})
