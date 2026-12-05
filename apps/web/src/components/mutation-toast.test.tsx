import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { MutationToast } from '@/components/mutation-toast'

const en = getMessages('en')

function renderToast(
  notice: Parameters<typeof MutationToast>[0]['notice'],
  onDismiss = vi.fn(),
) {
  render(
    <MessagesProvider locale="en" messages={en}>
      <MutationToast notice={notice} onDismiss={onDismiss} />
    </MessagesProvider>,
  )
  return onDismiss
}

describe('MutationToast', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders nothing without a notice', () => {
    renderToast(null)

    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows the failure copy and dismisses from the button', () => {
    const onDismiss = renderToast({ failure: 'offline' })

    expect(screen.getByText(en.common.offline)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.common.dismiss }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('dismisses itself after the visible window', () => {
    vi.useFakeTimers()
    const onDismiss = renderToast({ failure: 'saveFailed' })

    act(() => {
      vi.advanceTimersByTime(5999)
    })
    expect(onDismiss).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
