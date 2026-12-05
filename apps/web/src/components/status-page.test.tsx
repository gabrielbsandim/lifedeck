import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { StatusPage } from '@/components/status-page'

describe('StatusPage', () => {
  it('shows the code, title, body, action and a home link', () => {
    render(
      <StatusPage
        code="404"
        title="Not found"
        body="Nothing here"
        homeLabel="Go home"
        action={<button type="button">Retry</button>}
      />,
    )
    expect(screen.getByText('404')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Not found' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute(
      'href',
      '/',
    )
    expect(screen.getByRole('link', { name: 'Lifedeck' })).toHaveAttribute(
      'href',
      '/',
    )
  })

  it('omits the code and action when not given', () => {
    render(<StatusPage title="Oops" body="Broke" homeLabel="Home" />)
    expect(screen.queryByText('404')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
