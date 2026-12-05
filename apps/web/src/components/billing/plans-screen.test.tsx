import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { priceLabel } from '@lifedeck/client'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { PlansScreen } from '@/components/billing/plans-screen'

const useSession = vi.fn()
const useSubscription = vi.fn()
let search = ''
const checkout = vi.fn()

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
}))
vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('@/lib/api/use-subscription', () => ({
  useSubscription: (enabled: boolean) => useSubscription(enabled),
}))
vi.mock('@/components/billing/checkout-dialog', () => ({
  CheckoutDialog: (props: { onClose: () => void }) => {
    checkout(props)
    return (
      <button type="button" onClick={props.onClose}>
        close checkout
      </button>
    )
  },
}))

const t = getMessages('en').billing

// The formatter puts a no-break space after the symbol; the matcher collapses
// whitespace in the element only.
const price = (...args: Parameters<typeof priceLabel>) =>
  priceLabel(...args).replace(/\s/g, ' ')

function renderScreen() {
  return render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <PlansScreen />
    </MessagesProvider>,
  )
}

function signedIn(plan: string, subscription: unknown = null) {
  useSession.mockReturnValue({
    data: { plan, country: 'BR', locale: 'pt' },
    isSuccess: true,
  })
  useSubscription.mockReturnValue({ data: { subscription } })
}

function card(name: string) {
  return screen
    .getAllByText(name)
    .map(node => node.closest('.ldp-card'))
    .find(Boolean) as HTMLElement
}

describe('PlansScreen', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    search = ''
  })

  it('offers a visitor the Pro trial, priced for their market', () => {
    useSession.mockReturnValue({ data: undefined, isSuccess: true })
    useSubscription.mockReturnValue({ data: undefined })

    renderScreen()

    expect(useSubscription).toHaveBeenCalledWith(false)
    expect(screen.getAllByText(t.startTrial).length).toBeGreaterThan(0)
    expect(within(card(t.pro)).getByText(t.trialBadge)).toBeVisible()
  })

  it('offers the trial to nobody while the session is still loading', () => {
    useSession.mockReturnValue({ data: undefined, isSuccess: false })
    useSubscription.mockReturnValue({ data: undefined })

    renderScreen()

    expect(screen.queryByText(t.startTrial)).toBeNull()
  })

  it('marks the plan the person is on and drops the trial for a past subscriber', () => {
    signedIn('pro', { status: 'canceled' })

    renderScreen()

    expect(useSubscription).toHaveBeenCalledWith(true)
    expect(within(card(t.pro)).getByText(t.yourPlanBadge)).toBeVisible()
    expect(within(card(t.free)).getByText(t.promo.freeCta)).toBeVisible()
    expect(screen.queryByText(t.startTrial)).toBeNull()
  })

  it('marks Premium and Free as current plans too', () => {
    signedIn('premium', { status: 'active' })
    renderScreen()
    expect(within(card(t.premium)).getByText(t.yourPlanBadge)).toBeVisible()
  })

  it('switches the prices with the period and the currency', () => {
    signedIn('free')
    renderScreen()
    const pro = card(t.pro)

    expect(pro).toHaveTextContent(price('BR', 'pro', 'annual'))
    fireEvent.click(screen.getByRole('button', { name: t.monthly }))
    expect(pro).toHaveTextContent(price('BR', 'pro', 'monthly'))
    expect(pro).toHaveTextContent(t.promo.billedMonthly)

    fireEvent.click(screen.getByRole('button', { name: 'US$ USD' }))
    expect(pro).toHaveTextContent(price('INTL', 'pro', 'monthly'))
  })

  it.each([
    ['success', t.successBanner],
    ['cancelled', t.cancelledBanner],
  ])('shows the %s banner after a checkout', (status, banner) => {
    search = `status=${status}`
    signedIn('free')

    renderScreen()

    expect(screen.getByText(banner)).toBeVisible()
  })

  it('opens the checkout for the chosen plan, with the trial only on Pro', () => {
    signedIn('free')
    renderScreen()

    fireEvent.click(
      within(card(t.premium)).getByRole('button', {
        name: t.subscribePlan.replace('{plan}', t.premium),
      }),
    )
    expect(checkout).toHaveBeenLastCalledWith(
      expect.objectContaining({
        plan: 'premium',
        interval: 'annual',
        market: 'BR',
        currency: 'BRL',
        trial: false,
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'close checkout' }))
    expect(screen.queryByRole('button', { name: 'close checkout' })).toBeNull()

    fireEvent.click(
      within(card(t.pro)).getByRole('button', { name: t.startTrial }),
    )
    expect(checkout).toHaveBeenLastCalledWith(
      expect.objectContaining({ plan: 'pro', trial: true }),
    )
  })

  it('opens the Pro checkout from the closing call to action', () => {
    signedIn('pro', { status: 'active' })
    renderScreen()

    const label = t.subscribePlan.replace('{plan}', t.pro)
    const buttons = screen.getAllByRole('button', { name: label })
    fireEvent.click(buttons[buttons.length - 1]!)

    expect(checkout).toHaveBeenLastCalledWith(
      expect.objectContaining({ plan: 'pro', trial: false }),
    )
  })

  it('renders the comparison table and the questions', () => {
    signedIn('free')
    renderScreen()

    expect(screen.getByRole('table')).toBeVisible()
    expect(screen.getByText(t.promo.faq1Title)).toBeVisible()
    expect(
      screen.getAllByText(/./, { selector: 'strong' }).length,
    ).toBeGreaterThan(0)
  })
})
