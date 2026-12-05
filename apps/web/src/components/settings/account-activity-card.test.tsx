import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { AccountActivityCard } from '@/components/settings/account-activity-card'

const useAccountActivity = vi.fn()

vi.mock('@/lib/api/use-account', () => ({
  useAccountActivity: () => useAccountActivity(),
}))

function renderCard(locale: 'en' | 'pt' = 'en') {
  return render(
    <MessagesProvider locale={locale} messages={getMessages(locale)}>
      <AccountActivityCard />
    </MessagesProvider>,
  )
}

const loaded = (data: unknown[]) => ({ data, isSuccess: true, isError: false })

describe('AccountActivityCard', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('names each event in the reader’s language, newest first, with its time', () => {
    useAccountActivity.mockReturnValue(
      loaded([
        {
          id: 'e-2',
          action: 'api_key.created',
          occurredAt: '2026-12-05T12:00:00.000Z',
        },
        {
          id: 'e-1',
          action: 'auth.signed_in',
          occurredAt: '2026-12-04T08:30:00.000Z',
        },
      ]),
    )

    renderCard('pt')

    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Chave de API criada')
    expect(items[1]).toHaveTextContent('Entrada na conta')
    expect(items[0]!.querySelector('time')).toHaveAttribute(
      'dateTime',
      '2026-12-05T12:00:00.000Z',
    )
  })

  it('says so when nothing was recorded yet', () => {
    useAccountActivity.mockReturnValue(loaded([]))

    renderCard()

    expect(screen.getByText('Nothing recorded yet.')).toBeVisible()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('shows neither a list nor the empty line while loading', () => {
    useAccountActivity.mockReturnValue({
      data: undefined,
      isSuccess: false,
      isError: false,
    })

    renderCard()

    expect(
      screen.getByRole('heading', { name: 'Recent activity' }),
    ).toBeVisible()
    expect(screen.queryByText('Nothing recorded yet.')).toBeNull()
  })

  it('reports a failed load', () => {
    useAccountActivity.mockReturnValue({
      data: undefined,
      isSuccess: false,
      isError: true,
    })

    renderCard()

    expect(screen.getByText(getMessages('en').common.error)).toBeVisible()
  })
})
