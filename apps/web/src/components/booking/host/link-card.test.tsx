import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { BookingPageView } from '@lifedeck/application'
import { LinkCard } from '@/components/booking/host/link-card'

const save = { mutate: vi.fn(), isPending: false }

vi.mock('@/lib/api/use-booking', () => ({
  useSaveBookingPage: () => save,
}))

const t = getMessages('en').bookingHost

const PAGE: BookingPageView = {
  id: 'p-1',
  slug: 'ana',
  displayName: 'Ana',
  headline: null,
  timezone: 'UTC',
  locale: 'en',
  cancelNoticeMin: 120,
  active: true,
}

function renderCard(page: Partial<BookingPageView> = {}) {
  render(
    <LinkCard page={{ ...PAGE, ...page }} origin="https://app.test/" t={t} />,
  )
}

describe('LinkCard', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    save.isPending = false
  })

  it('shows the public address and the open and share links', () => {
    renderCard()

    expect(screen.getByText('https://app.test/b/ana')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t.link.open })).toHaveAttribute(
      'href',
      'https://app.test/b/ana',
    )
    const share = screen.getByRole('link', { name: t.link.share })
    expect(share.getAttribute('href')).toBe(
      `https://wa.me/?text=${encodeURIComponent(
        t.link.shareText.replace('{url}', 'https://app.test/b/ana'),
      )}`,
    )
    expect(screen.queryByText(t.link.paused)).not.toBeInTheDocument()
  })

  it('copies the address to the clipboard and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    renderCard()

    fireEvent.click(screen.getByRole('button', { name: t.link.copy }))

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: t.link.copied }),
      ).toBeInTheDocument(),
    )
    expect(writeText).toHaveBeenCalledWith('https://app.test/b/ana')
  })

  it('pauses an active page', () => {
    renderCard()

    fireEvent.click(screen.getByRole('button', { name: t.link.pause }))

    expect(save.mutate).toHaveBeenCalledWith({ slug: 'ana', active: false })
  })

  it('flags a paused page and offers to resume it', () => {
    renderCard({ active: false })

    expect(screen.getByText(t.link.paused)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t.link.resume }))
    expect(save.mutate).toHaveBeenCalledWith({ slug: 'ana', active: true })
  })
})
