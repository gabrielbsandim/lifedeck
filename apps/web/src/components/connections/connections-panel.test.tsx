import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { ConnectionsPanel } from '@/components/connections/connections-panel'

const useSession = vi.fn()
const useCalendarConnections = vi.fn()
const disconnect = { mutate: vi.fn(), isPending: false }
const pairing = {
  mutate: vi.fn(),
  isPending: false,
  isError: false,
  data: undefined as unknown,
}
const useWhatsappChannel = vi.fn()

vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('@/lib/api/use-calendar-connections', () => ({
  useCalendarConnections: (enabled: boolean) => useCalendarConnections(enabled),
  useDisconnectCalendar: () => disconnect,
}))
vi.mock('@/lib/api/use-pairing', () => ({
  useStartWhatsappPairing: () => pairing,
  useWhatsappChannel: () => useWhatsappChannel(),
}))

const t = getMessages('en').getStarted

function session(features: object, entitlements: string[] = []) {
  useSession.mockReturnValue({ data: { features, entitlements } })
}

function renderPanel() {
  return render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <ConnectionsPanel />
    </MessagesProvider>,
  )
}

describe('ConnectionsPanel', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    disconnect.isPending = false
    Object.assign(pairing, {
      isPending: false,
      isError: false,
      data: undefined,
    })
    useCalendarConnections.mockReturnValue({ data: [] })
    useWhatsappChannel.mockReturnValue({ data: undefined })
  })

  it('shows no card for a feature that is off, or before the session loads', () => {
    useSession.mockReturnValue({ data: undefined })

    const { container } = renderPanel()

    expect(container.textContent).toBe('')
  })

  describe('calendar', () => {
    it('sends an entitled user to connect Google', () => {
      session({ calendar: true }, ['calendarSync'])

      renderPanel()

      expect(useCalendarConnections).toHaveBeenCalledWith(true)
      expect(
        screen.getByRole('link', { name: t.calendarAction }),
      ).toHaveAttribute('href', '/api/v1/calendar/google/connect')
    })

    it('sends anyone else to the plans', () => {
      session({ calendar: true })

      renderPanel()

      expect(
        screen.getByRole('link', { name: t.calendarUpgrade }),
      ).toHaveAttribute('href', '/settings/billing')
    })

    it('lists each connection and disconnects one only after a confirmation', () => {
      session({ calendar: true }, ['calendarSync'])
      useCalendarConnections.mockReturnValue({
        data: [
          { id: 'c-1', accountEmail: 'ana@example.com' },
          { id: 'c-2', accountEmail: null },
        ],
      })
      renderPanel()

      expect(screen.getByText('ana@example.com')).toBeVisible()
      expect(screen.getByText('Google account')).toBeVisible()
      expect(
        screen.getByRole('link', { name: 'Add another calendar' }),
      ).toBeVisible()

      fireEvent.click(screen.getAllByRole('button', { name: 'Disconnect' })[0]!)
      expect(screen.getByText(/Disconnect this calendar\?/)).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByText(/Disconnect this calendar\?/)).toBeNull()
      expect(disconnect.mutate).not.toHaveBeenCalled()

      fireEvent.click(screen.getAllByRole('button', { name: 'Disconnect' })[1]!)
      const confirm = screen.getAllByRole('button', { name: 'Disconnect' })
      fireEvent.click(confirm[confirm.length - 1]!)

      expect(disconnect.mutate).toHaveBeenCalledWith('c-2')
      expect(screen.queryByText(/Disconnect this calendar\?/)).toBeNull()
    })

    it('holds the confirmation while a disconnect is running', () => {
      session({ calendar: true }, ['calendarSync'])
      useCalendarConnections.mockReturnValue({
        data: [{ id: 'c-1', accountEmail: 'ana@example.com' }],
      })
      disconnect.isPending = true
      renderPanel()

      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))

      expect(screen.getByRole('button', { name: 'Disconnect' })).toBeDisabled()
    })
  })

  describe('whatsapp', () => {
    it('starts pairing from the idle card', () => {
      session({ whatsapp: true })
      renderPanel()

      expect(screen.getByText(t.whatsappTitle)).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: t.waConnect }))

      expect(pairing.mutate).toHaveBeenCalledWith(undefined)
    })

    it('reports a pairing that could not start', () => {
      session({ whatsapp: true })
      pairing.isError = true

      renderPanel()

      expect(screen.getByText(t.whatsappErr)).toBeVisible()
    })

    it('while waiting, links to WhatsApp with the code in a readable message', () => {
      session({ whatsapp: true })
      pairing.data = { status: 'pending', code: '482913', waNumber: '5511999' }

      renderPanel()

      const message = encodeURIComponent(
        t.waMessage.replace('{code}', '482913'),
      )
      expect(screen.getByRole('link', { name: t.waOpen })).toHaveAttribute(
        'href',
        `https://wa.me/5511999?text=${message}`,
      )
      expect(screen.getByText('482913')).toBeVisible()
      expect(screen.getByText(t.waWaiting)).toBeVisible()
    })

    it('falls back to the deep link the server sent when no number is known', () => {
      session({ whatsapp: true })
      pairing.data = {
        status: 'pending',
        code: '482913',
        deepLink: 'https://wa.me/?text=hi',
      }

      renderPanel()

      expect(screen.getByRole('link', { name: t.waOpen })).toHaveAttribute(
        'href',
        'https://wa.me/?text=hi',
      )
    })

    it('waits without a link when there is neither a number nor a deep link', () => {
      session({ whatsapp: true })
      pairing.data = { status: 'pending', code: '482913' }

      renderPanel()

      expect(screen.queryByRole('link', { name: t.waOpen })).toBeNull()
      expect(screen.getByText(t.waWaiting)).toBeVisible()
    })

    it('uses the channel number when the pairing did not return one', () => {
      session({ whatsapp: true })
      pairing.data = { status: 'pending', code: '1' }
      useWhatsappChannel.mockReturnValue({
        data: { status: 'none', waNumber: '55' },
      })

      renderPanel()

      expect(screen.getByRole('link', { name: t.waOpen })).toHaveAttribute(
        'href',
        expect.stringMatching(/^https:\/\/wa\.me\/55\?text=/),
      )
    })

    type Linked = {
      channel?: { status: string }
      pairing?: { status: string }
    }
    it.each<[string, Linked]>([
      ['the channel', { channel: { status: 'linked' } }],
      ['the pairing', { pairing: { status: 'linked' } }],
    ])('says it is connected once %s reports it', (_, state) => {
      session({ whatsapp: true })
      useWhatsappChannel.mockReturnValue({ data: state.channel })
      pairing.data = state.pairing

      renderPanel()

      expect(screen.getByText(t.waConnectedTitle)).toBeVisible()
      expect(screen.queryByRole('button', { name: t.waConnect })).toBeNull()
    })
  })
})
