import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { BookingPageView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { PagePanel } from '@/components/booking/host/page-panel'

const save = {
  mutate: vi.fn(),
  isPending: false,
  isSuccess: false,
  error: null as unknown,
}

vi.mock('@/lib/api/use-booking', () => ({ useSaveBookingPage: () => save }))

const en = getMessages('en')
const t = en.bookingHost

const PAGE: BookingPageView = {
  id: 'p-1',
  slug: 'ana',
  displayName: 'Ana',
  headline: 'Coach',
  timezone: 'America/Sao_Paulo',
  locale: 'pt',
  cancelNoticeMin: 24 * 60,
  active: true,
}

function renderPanel(page: Partial<BookingPageView> = {}) {
  render(
    <MessagesProvider locale="en" messages={en}>
      <PagePanel page={{ ...PAGE, ...page }} />
    </MessagesProvider>,
  )
}

describe('PagePanel', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    save.isPending = false
    save.isSuccess = false
    save.error = null
  })

  it('starts from the saved page', () => {
    renderPanel()

    expect(screen.getByLabelText(t.page.displayName)).toHaveValue('Ana')
    expect(screen.getByLabelText(t.page.headline)).toHaveValue('Coach')
    expect(screen.getByLabelText(t.page.slug)).toHaveValue('ana')
    expect(screen.getByLabelText(t.page.timezone)).toHaveValue(
      'America/Sao_Paulo',
    )
    expect(screen.getByLabelText(t.page.cancelNotice)).toHaveValue('24')
    expect(screen.getByLabelText(t.page.language)).toHaveValue('pt')
  })

  it('saves the edited page with a normalized slug and minutes of notice', () => {
    renderPanel()

    fireEvent.change(screen.getByLabelText(t.page.displayName), {
      target: { value: '  Ana Souza ' },
    })
    fireEvent.change(screen.getByLabelText(t.page.headline), {
      target: { value: '' },
    })
    fireEvent.change(screen.getByLabelText(t.page.slug), {
      target: { value: 'Ana-Souza' },
    })
    fireEvent.change(screen.getByLabelText(t.page.timezone), {
      target: { value: 'Europe/Lisbon' },
    })
    fireEvent.change(screen.getByLabelText(t.page.cancelNotice), {
      target: { value: '48' },
    })
    fireEvent.change(screen.getByLabelText(t.page.language), {
      target: { value: 'en' },
    })
    fireEvent.click(screen.getByRole('button', { name: t.save }))

    expect(save.mutate).toHaveBeenCalledWith({
      slug: 'ana-souza',
      displayName: 'Ana Souza',
      headline: null,
      timezone: 'Europe/Lisbon',
      locale: 'en',
      cancelNoticeMin: 48 * 60,
    })
  })

  it('keeps an unusual notice as an option and keeps the list sorted', () => {
    renderPanel({ cancelNoticeMin: 6 * 60, headline: null })

    const select = screen.getByLabelText(t.page.cancelNotice)
    expect(select).toHaveValue('6')
    const labels = Array.from(select.querySelectorAll('option')).map(
      option => option.value,
    )
    expect(labels).toEqual(['0', '1', '2', '4', '6', '12', '24', '48', '72'])
    expect(screen.getByLabelText(t.page.headline)).toHaveValue('')
  })

  it('shows the saved confirmation', () => {
    save.isSuccess = true

    renderPanel()

    expect(screen.getByRole('status')).toHaveTextContent(t.saved)
  })

  it('shows the server error', () => {
    save.error = new Error('Link is taken')

    renderPanel()

    expect(screen.getByRole('alert')).toHaveTextContent('Link is taken')
  })
})
