import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { OnboardingCard } from '@/components/onboarding-card'

const createGuest = {
  mutate: vi.fn(),
  isPending: false,
  isError: false,
}
vi.mock('@/lib/api/use-session', () => ({ useCreateGuest: () => createGuest }))
vi.mock('@/lib/api/dates', () => ({
  browserTimeZone: () => 'America/Sao_Paulo',
}))
vi.mock('@/components/auth-dialog', () => ({
  AuthDialog: ({
    open,
    initialMode,
  }: {
    open: boolean
    initialMode?: string
  }) => (open ? <p>auth dialog {initialMode}</p> : null),
}))

const t = getMessages('en')

function renderCard() {
  render(
    <MessagesProvider locale="en" messages={t}>
      <OnboardingCard />
    </MessagesProvider>,
  )
}

function nameInput() {
  return screen.getByLabelText(t.onboarding.namePlaceholder)
}

describe('OnboardingCard', () => {
  beforeEach(() => {
    createGuest.mutate.mockReset()
    createGuest.isPending = false
    createGuest.isError = false
  })

  it('introduces the product', () => {
    renderCard()

    expect(screen.getByText(t.app.tagline)).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: t.onboarding.title }),
    ).toBeInTheDocument()
  })

  it('keeps the start button disabled until a name is typed', () => {
    renderCard()
    const start = screen.getByRole('button', { name: t.onboarding.start })

    expect(start).toBeDisabled()

    fireEvent.change(nameInput(), { target: { value: '  ' } })
    expect(start).toBeDisabled()

    fireEvent.change(nameInput(), { target: { value: 'Ana' } })
    expect(start).toBeEnabled()
  })

  it('creates a guest with the trimmed name, locale and timezone', () => {
    renderCard()

    fireEvent.change(nameInput(), { target: { value: '  Ana  ' } })
    fireEvent.click(screen.getByRole('button', { name: t.onboarding.start }))

    expect(createGuest.mutate).toHaveBeenCalledWith({
      displayName: 'Ana',
      locale: 'en',
      timezone: 'America/Sao_Paulo',
    })
  })

  it('does not submit a blank name', () => {
    renderCard()

    fireEvent.change(nameInput(), { target: { value: '   ' } })
    fireEvent.submit(nameInput().closest('form')!)

    expect(createGuest.mutate).not.toHaveBeenCalled()
  })

  it('shows an error when guest creation fails', () => {
    createGuest.isError = true

    renderCard()

    expect(screen.getByText(t.common.error)).toBeInTheDocument()
  })

  it('opens the sign-in dialog for returning users', () => {
    renderCard()

    expect(screen.queryByText(/auth dialog/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: t.auth.haveAccount }))

    expect(screen.getByText('auth dialog signin')).toBeInTheDocument()
  })
})
