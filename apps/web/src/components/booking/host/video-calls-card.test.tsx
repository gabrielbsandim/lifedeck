import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { VideoConnectionView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import {
  VideoCallsCard,
  VideoNotice,
} from '@/components/booking/host/video-calls-card'

const useVideoConnections = vi.fn()
const disconnect = {
  mutate: vi.fn(),
  isPending: false,
  variables: undefined as string | undefined,
}

vi.mock('@/lib/api/use-video-connections', async original => ({
  ...(await original<object>()),
  useVideoConnections: () => useVideoConnections(),
  useDisconnectVideo: () => disconnect,
}))

const en = getMessages('en')
const t = en.bookingHost.services
const v = en.bookingHost.video

const connection = (accountEmail: string | null) => ({
  id: 'c-1',
  accountEmail,
  connectedAt: '2030-01-01T00:00:00.000Z',
})

const ZOOM_FREE: VideoConnectionView = {
  provider: 'zoom',
  available: true,
  connection: null,
}
const TEAMS_LINKED: VideoConnectionView = {
  provider: 'teams',
  available: true,
  connection: connection('ana@corp.test'),
}

function wrap(node: React.ReactNode) {
  return (
    <MessagesProvider locale="en" messages={en}>
      {node}
    </MessagesProvider>
  )
}

describe('VideoNotice', () => {
  it('says the provider is not available yet', () => {
    render(
      wrap(
        <VideoNotice
          provider="zoom"
          views={[{ ...ZOOM_FREE, available: false }]}
        />,
      ),
    )

    expect(screen.getByRole('status')).toHaveTextContent(
      t.videoUnavailable.replace(
        '{provider}',
        en.booking.places['online-zoom'],
      ),
    )
  })

  it('asks to connect an available but unlinked provider and gives the hint', () => {
    render(wrap(<VideoNotice provider="zoom" views={[ZOOM_FREE]} />))

    expect(
      screen.getByRole('link', {
        name: t.videoConnect.replace('{provider}', 'Zoom'),
      }),
    ).toHaveAttribute('href', '/api/v1/booking/video/zoom/connect')
    expect(screen.getByText(t.zoomHint)).toBeInTheDocument()
  })

  it('shows only the hint once the provider is connected', () => {
    render(wrap(<VideoNotice provider="teams" views={[TEAMS_LINKED]} />))

    expect(screen.getByText(t.teamsHint)).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('treats a missing list as unavailable', () => {
    render(wrap(<VideoNotice provider="teams" views={undefined} />))

    expect(screen.getByRole('status')).toHaveTextContent(
      'Microsoft Teams calls are not available yet.',
    )
  })
})

describe('VideoCallsCard', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    disconnect.isPending = false
    disconnect.variables = undefined
    window.history.replaceState(null, '', '/')
  })

  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('renders nothing while there is no provider on offer', () => {
    useVideoConnections.mockReturnValue({
      data: [{ ...ZOOM_FREE, available: false }],
    })

    const { container } = render(wrap(<VideoCallsCard />))

    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing before the connections load', () => {
    useVideoConnections.mockReturnValue({ data: undefined })

    const { container } = render(wrap(<VideoCallsCard />))

    expect(container).toBeEmptyDOMElement()
  })

  it('lists connected and unconnected providers', () => {
    useVideoConnections.mockReturnValue({
      data: [ZOOM_FREE, TEAMS_LINKED],
    })

    render(wrap(<VideoCallsCard />))

    expect(screen.getByRole('heading', { name: v.title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: v.connect })).toHaveAttribute(
      'href',
      '/api/v1/booking/video/zoom/connect',
    )
    expect(
      screen.getByText(v.connectedAs.replace('{email}', 'ana@corp.test')),
    ).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows a plain connected label when the account has no email', () => {
    useVideoConnections.mockReturnValue({
      data: [{ ...TEAMS_LINKED, connection: connection(null) }],
    })

    render(wrap(<VideoCallsCard />))

    expect(screen.getByText(v.connectedPlain)).toBeInTheDocument()
  })

  it('disconnects a linked provider', () => {
    useVideoConnections.mockReturnValue({ data: [TEAMS_LINKED] })
    render(wrap(<VideoCallsCard />))

    fireEvent.click(screen.getByRole('button', { name: v.disconnect }))

    expect(disconnect.mutate).toHaveBeenCalledWith('teams')
  })

  it('disables the button of the provider being disconnected', () => {
    useVideoConnections.mockReturnValue({ data: [TEAMS_LINKED] })
    disconnect.isPending = true
    disconnect.variables = 'teams'

    render(wrap(<VideoCallsCard />))

    expect(screen.getByRole('button', { name: v.disconnect })).toBeDisabled()
  })

  it('confirms a connection the provider just completed', () => {
    window.history.replaceState(null, '', '/?video=connected')
    useVideoConnections.mockReturnValue({ data: [ZOOM_FREE] })

    render(wrap(<VideoCallsCard />))

    expect(screen.getByRole('status')).toHaveTextContent(v.outcome.connected)
  })

  it('reports a failed connection', () => {
    window.history.replaceState(null, '', '/?video=error')
    useVideoConnections.mockReturnValue({ data: [ZOOM_FREE] })

    render(wrap(<VideoCallsCard />))

    expect(screen.getByRole('status')).toHaveTextContent(v.outcome.error)
  })

  it('ignores an unknown outcome in the address', () => {
    window.history.replaceState(null, '', '/?video=whatever')
    useVideoConnections.mockReturnValue({ data: [ZOOM_FREE] })

    render(wrap(<VideoCallsCard />))

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
