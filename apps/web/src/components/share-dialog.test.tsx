import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { ShareDialog } from '@/components/share-dialog'

const links = vi.fn()
const createLink = { mutate: vi.fn(), isPending: false }
const revokeLink = { mutate: vi.fn() }
const invite = {
  mutate: vi.fn(),
  isPending: false,
  isSuccess: false,
}

vi.mock('@/lib/api/use-share', () => ({
  useShareLinks: () => links(),
  useCreateShareLink: () => createLink,
  useRevokeShareLink: () => revokeLink,
  useInviteToList: () => invite,
}))

const en = getMessages('en')
const t = en.share

function renderDialog(onClose = vi.fn()) {
  render(
    <MessagesProvider locale="en" messages={en}>
      <ShareDialog listId="list-1" open onClose={onClose} />
    </MessagesProvider>,
  )
  return onClose
}

describe('ShareDialog', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    links.mockReturnValue({ data: [] })
    invite.isSuccess = false
    invite.isPending = false
    createLink.isPending = false
  })

  it('creates a link with the selected role', () => {
    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: t.roleViewer }))
    expect(
      screen
        .getByRole('button', { name: t.roleViewer })
        .getAttribute('aria-pressed'),
    ).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: t.create }))

    expect(createLink.mutate).toHaveBeenCalledWith({ role: 'viewer' })
  })

  it('shows the existing link, copies it and revokes it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    links.mockReturnValue({ data: [{ id: 'link-1', token: 'tok123' }] })
    renderDialog()

    const url = `${window.location.origin}/share/tok123`
    expect(screen.getByText(url)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: t.copy }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.copied })).toBeTruthy(),
    )
    expect(writeText).toHaveBeenCalledWith(url)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.copy })).toBeTruthy(),
    )

    fireEvent.click(screen.getByRole('button', { name: t.revoke }))
    expect(revokeLink.mutate).toHaveBeenCalledWith('link-1')
    vi.useRealTimers()
  })

  it('invites by trimmed email and clears the field on success', () => {
    invite.mutate.mockImplementation((_input, options) => options.onSuccess())
    renderDialog()
    const field = screen.getByLabelText(t.inviteTitle) as HTMLInputElement

    fireEvent.change(field, { target: { value: '  ana@example.com ' } })
    fireEvent.click(screen.getByRole('button', { name: t.sendInvite }))

    expect(invite.mutate).toHaveBeenCalledWith(
      { email: 'ana@example.com', role: 'editor' },
      expect.any(Object),
    )
    expect(field.value).toBe('')
  })

  it('ignores a blank invite submitted from the form', () => {
    renderDialog()
    const field = screen.getByLabelText(t.inviteTitle)

    fireEvent.change(field, { target: { value: '   ' } })
    fireEvent.submit(field.closest('form')!)

    expect(invite.mutate).not.toHaveBeenCalled()
  })

  it('confirms a sent invite and closes from the footer button', () => {
    invite.isSuccess = true
    const onClose = renderDialog()

    expect(screen.getByText(t.invited)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t.close }))
    expect(onClose).toHaveBeenCalled()
  })
})
