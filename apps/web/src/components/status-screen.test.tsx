import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { StatusScreen } from '@/components/status-screen'

const useHealth = vi.fn()
vi.mock('@/lib/api/use-health', () => ({ useHealth: () => useHealth() }))

const t = getMessages('en').status
const common = getMessages('en').common

function renderScreen() {
  return render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <StatusScreen />
    </MessagesProvider>,
  )
}

function report(status: string, extra: Record<string, unknown> = {}) {
  useHealth.mockReturnValue({
    isPending: false,
    data: {
      status,
      checkedAt: '2026-12-01T10:00:00.000Z',
      version: 'abc123',
      components: [
        { name: 'database', status: 'up', latencyMs: 12 },
        { name: 'mystery-service', status: 'down', latencyMs: 340 },
      ],
      ...extra,
    },
  })
}

beforeEach(() => useHealth.mockReset())

describe('StatusScreen', () => {
  it('shows the loading state while pending', () => {
    useHealth.mockReturnValue({ isPending: true, data: undefined })
    renderScreen()
    expect(screen.getByText(common.loading)).toBeInTheDocument()
  })

  it('shows the error state when there is no report', () => {
    useHealth.mockReturnValue({ isPending: false, data: undefined })
    renderScreen()
    expect(screen.getByText(common.error)).toBeInTheDocument()
  })

  it('shows the operational banner, components, latency and version', () => {
    report('ok')
    renderScreen()
    expect(screen.getByText(t.operational)).toBeInTheDocument()
    expect(screen.getByText('12 ms')).toBeInTheDocument()
    expect(screen.getByText('340 ms')).toBeInTheDocument()
    expect(screen.getByText(t.componentUp)).toBeInTheDocument()
    expect(screen.getByText(t.componentDown)).toBeInTheDocument()
    expect(screen.getByText('mystery-service')).toBeInTheDocument()
    expect(screen.getByText(`${t.version}: abc123`)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t.backToApp })).toHaveAttribute(
      'href',
      '/',
    )
  })

  it('shows the degraded banner', () => {
    report('degraded')
    renderScreen()
    expect(screen.getByText(t.degraded)).toBeInTheDocument()
  })

  it('shows the down banner and hides a missing version', () => {
    report('down', { version: null })
    renderScreen()
    expect(screen.getByText(t.down)).toBeInTheDocument()
    expect(screen.queryByText(new RegExp(`${t.version}:`))).toBeNull()
  })
})
