import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { DocumentScreen } from '@/components/document/document-screen'

const messages = getMessages('en')

function withMessages(node: React.ReactNode) {
  return render(
    <MessagesProvider locale="en" messages={messages}>
      {node}
    </MessagesProvider>,
  )
}

describe('DocumentScreen', () => {
  const document = {
    title: 'House rules',
    intro: 'Read **all** of it.',
    sections: [
      {
        title: 'Basics',
        blocks: [
          { kind: 'p' as const, text: 'One paragraph.' },
          { kind: 'list' as const, items: ['First', '[Second](/second)'] },
        ],
      },
    ],
  }

  it('renders paragraphs and lists of each section', () => {
    withMessages(<DocumentScreen document={document} />)

    expect(screen.getByRole('heading', { name: 'Basics' })).toBeVisible()
    expect(screen.getByText('One paragraph.')).toBeVisible()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Second' })).toHaveAttribute(
      'href',
      '/second',
    )
    expect(screen.getByText('all').tagName).toBe('STRONG')
  })

  it('shows no eyebrow unless one is given', () => {
    const { container } = withMessages(<DocumentScreen document={document} />)

    expect(container.querySelector('main > p.text-brand-accent')).toBeNull()
  })
})
