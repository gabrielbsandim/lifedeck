import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { PublicBookingPageView } from '@lifedeck/application'
import {
  BookingHeader,
  BookingPageView,
  BookingShell,
  placeLabel,
} from '@/components/booking/booking-page-view'

const t = getMessages('en').booking

const PAGE: PublicBookingPageView = {
  slug: 'ana',
  displayName: 'Ana Souza',
  headline: 'Therapy and coaching',
  timezone: 'America/Sao_Paulo',
  locale: 'en',
  services: [
    {
      id: 'svc-1',
      name: 'First session',
      description: 'We talk about your goals.',
      durationMin: 50,
      locationKind: 'online-zoom',
      priceLabel: 'R$ 120',
      requiresApproval: true,
      allowRecurring: false,
    },
    {
      id: 'svc-2',
      name: 'Follow up',
      description: null,
      durationMin: 30,
      locationKind: 'somewhere-new',
      priceLabel: null,
      requiresApproval: false,
      allowRecurring: false,
    },
  ],
}

describe('placeLabel', () => {
  it('translates a known kind and echoes an unknown one', () => {
    expect(placeLabel(t, 'in-person')).toBe(t.places['in-person'])
    expect(placeLabel(t, 'somewhere-new')).toBe('somewhere-new')
  })

  it('does not read inherited object keys as places', () => {
    expect(placeLabel(t, 'toString')).toBe('toString')
  })
})

describe('BookingShell', () => {
  it('wraps the content and credits the product', () => {
    render(
      <BookingShell t={t}>
        <p>inside</p>
      </BookingShell>,
    )

    expect(screen.getByText('inside')).toBeInTheDocument()
    expect(screen.getByText(t.poweredBy)).toBeInTheDocument()
  })
})

describe('BookingHeader', () => {
  it('shows the name and the headline', () => {
    render(<BookingHeader page={PAGE} />)

    expect(
      screen.getByRole('heading', { name: 'Ana Souza' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Therapy and coaching')).toBeInTheDocument()
  })

  it('leaves the headline out when the host has none', () => {
    render(<BookingHeader page={{ ...PAGE, headline: null }} />)

    expect(screen.queryByText('Therapy and coaching')).not.toBeInTheDocument()
  })
})

describe('BookingPageView', () => {
  it('calls a service without a name a meeting', () => {
    const [first] = PAGE.services
    render(
      <BookingPageView
        page={{ ...PAGE, services: [{ ...first!, name: null }] }}
        t={t}
      />,
    )

    expect(
      screen.getByRole('heading', { level: 3, name: t.meeting }),
    ).toBeInTheDocument()
  })

  it('lists each service as a link to its booking flow', () => {
    render(<BookingPageView page={PAGE} t={t} />)

    const links = screen.getAllByRole('link')
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      '/b/ana/svc-1',
      '/b/ana/svc-2',
    ])
    expect(
      screen.getByRole('heading', { name: t.chooseService }),
    ).toBeInTheDocument()
  })

  it('shows price, description, duration, place and approval for a rich service', () => {
    render(<BookingPageView page={PAGE} t={t} />)

    const card = within(screen.getAllByRole('link')[0]!)
    expect(card.getByText('First session')).toBeInTheDocument()
    expect(card.getByText('R$ 120')).toBeInTheDocument()
    expect(card.getByText('We talk about your goals.')).toBeInTheDocument()
    expect(card.getByText(t.minutes.replace('{n}', '50'))).toBeInTheDocument()
    expect(card.getByText(t.places['online-zoom'])).toBeInTheDocument()
    expect(card.getByText(t.needsApproval)).toBeInTheDocument()
  })

  it('omits price, description and approval for a plain service', () => {
    render(<BookingPageView page={PAGE} t={t} />)

    const card = within(screen.getAllByRole('link')[1]!)
    expect(card.getByText('Follow up')).toBeInTheDocument()
    expect(card.getByText('somewhere-new')).toBeInTheDocument()
    expect(card.queryByText(t.needsApproval)).not.toBeInTheDocument()
    expect(card.queryByText(/R\$/)).not.toBeInTheDocument()
  })
})
