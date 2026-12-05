import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { BookingClientView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { ClientsPanel } from '@/components/booking/host/clients-panel'

const useBookingClients = vi.fn()
const save = { mutate: vi.fn(), isPending: false, error: null as unknown }

vi.mock('@/lib/api/use-booking', () => ({
  useBookingClients: (search: string) => useBookingClients(search),
  useSaveBookingClient: () => save,
}))

const en = getMessages('en')
const t = en.bookingHost

const BIA: BookingClientView = {
  id: 'c-1',
  name: 'Bia',
  email: 'bia@example.com',
  phone: '+5511999990000',
  notes: 'Prefers mornings',
  createdAt: '2030-01-01T00:00:00.000Z',
}

function renderPanel() {
  render(
    <MessagesProvider locale="en" messages={en}>
      <ClientsPanel />
    </MessagesProvider>,
  )
}

function list(data: BookingClientView[] | undefined) {
  useBookingClients.mockReturnValue({ isPending: data === undefined, data })
}

describe('ClientsPanel', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    save.isPending = false
    save.error = null
    list([BIA])
  })

  it('lists clients with their contacts', () => {
    renderPanel()

    expect(screen.getByText('Bia')).toBeInTheDocument()
    expect(
      screen.getByText('bia@example.com · +5511999990000'),
    ).toBeInTheDocument()
  })

  it('says there are no clients yet', () => {
    list([])

    renderPanel()

    expect(screen.getByText(t.clients.empty)).toBeInTheDocument()
  })

  it('shows neither list nor empty state while loading', () => {
    list(undefined)

    renderPanel()

    expect(screen.queryByText(t.clients.empty)).not.toBeInTheDocument()
    expect(screen.queryByText('Bia')).not.toBeInTheDocument()
  })

  it('searches as the host types', () => {
    renderPanel()

    fireEvent.change(screen.getByLabelText(t.clients.search), {
      target: { value: 'bi' },
    })

    expect(useBookingClients).toHaveBeenLastCalledWith('bi')
  })

  it('adds a client from an empty form', () => {
    save.mutate.mockImplementation((_input, options) => options.onSuccess())
    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: t.clients.add }))
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.change(dialog.getByLabelText(t.clients.name), {
      target: { value: '  Caio ' },
    })
    fireEvent.click(dialog.getByRole('button', { name: t.save }))

    expect(save.mutate.mock.calls[0]![0]).toEqual({
      id: undefined,
      input: { name: 'Caio', email: null, phone: null, notes: null },
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('edits an existing client with the fields filled in', () => {
    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: t.edit }))
    const dialog = within(screen.getByRole('dialog', { name: 'Bia' }))
    expect(dialog.getByLabelText(t.clients.email)).toHaveValue(
      'bia@example.com',
    )
    fireEvent.change(dialog.getByLabelText(t.clients.email), {
      target: { value: ' new@example.com ' },
    })
    fireEvent.change(dialog.getByLabelText(t.clients.phone), {
      target: { value: '123' },
    })
    fireEvent.change(dialog.getByLabelText(t.clients.notes), {
      target: { value: 'Afternoons' },
    })
    fireEvent.click(dialog.getByRole('button', { name: t.save }))

    expect(save.mutate.mock.calls[0]![0]).toEqual({
      id: 'c-1',
      input: {
        name: 'Bia',
        email: 'new@example.com',
        phone: '123',
        notes: 'Afternoons',
      },
    })
  })

  it('shows a client without email or phone and an editor with empty fields', () => {
    list([{ ...BIA, email: null, phone: null, notes: null }])
    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: t.edit }))

    expect(screen.getByLabelText(t.clients.email)).toHaveValue('')
    expect(screen.getByLabelText(t.clients.notes)).toHaveValue('')
  })

  it('shows the server error and keeps the dialog open', () => {
    save.error = new Error('Name already used')
    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: t.clients.add }))

    expect(screen.getByRole('alert')).toHaveTextContent('Name already used')
  })

  it('closes the dialog on cancel', () => {
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: t.clients.add }))

    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: t.cancel,
      }),
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
