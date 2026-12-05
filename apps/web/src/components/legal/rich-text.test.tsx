import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { renderRichText } from '@/components/legal/rich-text'
import { COMPANY_CNPJ, COMPANY_EMAIL, COMPANY_NAME } from '@/lib/site'

function html(text: string) {
  return render(<p>{renderRichText(text)}</p>).container.firstElementChild!
}

describe('renderRichText', () => {
  it('keeps plain text as it is', () => {
    expect(html('Nothing to format.').innerHTML).toBe('Nothing to format.')
  })

  it('bolds, and formats inside the bold too', () => {
    const p = html('Read **the [terms](/terms)** first.')

    expect(p.querySelector('strong a')).toHaveAttribute('href', '/terms')
    expect(p).toHaveTextContent('Read the terms first.')
  })

  it.each(['/privacy', 'https://example.com', 'mailto:a@b.co'])(
    'links %s',
    href => {
      expect(html(`[here](${href})`).querySelector('a')).toHaveAttribute(
        'href',
        href,
      )
    },
  )

  it('renders a link to any other scheme as plain text', () => {
    const p = html('[click](javascript:alert(1))')

    expect(p.querySelector('a')).toBeNull()
    expect(p.querySelector('span')).toHaveTextContent('click')
  })

  it('fills the company tokens and links the email', () => {
    const p = html('{company}, CNPJ {cnpj}, {email}')

    expect(p).toHaveTextContent(
      `${COMPANY_NAME}, CNPJ ${COMPANY_CNPJ}, ${COMPANY_EMAIL}`,
    )
    expect(p.querySelector('a')).toHaveAttribute(
      'href',
      `mailto:${COMPANY_EMAIL}`,
    )
  })
})
