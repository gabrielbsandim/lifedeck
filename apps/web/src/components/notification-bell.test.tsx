import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { NotificationView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { createWrapper } from '@/lib/api/test-utils'
import { NotificationBell } from '@/components/notification-bell'

const en = getMessages('en')

const REMINDER: NotificationView = {
  id: '11111111-1111-4111-8111-111111111111',
  type: 'event-reminder',
  data: {
    eventId: 'e1',
    title: 'Dentist',
    startsAt: '2026-07-28T18:30:00.000Z',
    minutesBefore: '30',
  },
  isRead: false,
  createdAt: '2026-07-28T18:00:00.000Z',
}

function stubApi(items: NotificationView[]) {
  const fetchMock = vi.fn(async (url: string) => {
    const body =
      url === '/api/v1/sessions/me'
        ? {
            data: {
              id: 'u1',
              displayName: 'Gabriel',
              timezone: 'America/Sao_Paulo',
            },
          }
        : { data: { items, unread: items.filter(i => !i.isRead).length } }
    return { ok: true, status: 200, json: async () => body }
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderBell() {
  const { Wrapper } = createWrapper()
  return render(
    <Wrapper>
      <MessagesProvider locale="en" messages={en}>
        <NotificationBell />
      </MessagesProvider>
    </Wrapper>,
  )
}

describe('NotificationBell', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders an event reminder with its title and time, not the raw type', async () => {
    stubApi([REMINDER])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))

    expect(await screen.findByText('Reminder: Dentist')).toBeInTheDocument()
    expect(screen.queryByText('event-reminder')).not.toBeInTheDocument()
    // The event's local start renders as a readable subtitle (São Paulo is
    // UTC-3, so 18:30Z is 3:30 PM on Jul 28).
    expect(screen.getByText(/Jul 28.*3:30/)).toBeInTheDocument()
  })

  it('shows an undelivered brief with its full text', async () => {
    stubApi([
      {
        ...REMINDER,
        type: 'daily-brief',
        data: { date: '2026-07-28', text: '☀️ Good morning!\n\n1/2 done' },
      },
    ])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))

    expect(
      await screen.findByText(en.notifications.dailyBrief),
    ).toBeInTheDocument()
    expect(screen.getByText(/1\/2 done/)).toBeInTheDocument()
  })

  it('names the habit of an undelivered check-in', async () => {
    stubApi([
      {
        ...REMINDER,
        type: 'habit-checkin',
        data: { habitId: 'h1', habitTitle: 'Meditate', text: 'Did you?' },
      },
    ])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))

    expect(
      await screen.findByText('Habit check-in: Meditate'),
    ).toBeInTheDocument()
  })

  it('names the task of an undelivered nudge', async () => {
    stubApi([
      {
        ...REMINDER,
        type: 'nudge',
        data: { taskId: 't1', taskTitle: 'Call dentist', text: 'Still there?' },
      },
    ])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))

    expect(
      await screen.findByText('Still pending: Call dentist'),
    ).toBeInTheDocument()
  })

  it('falls back to a generic label for an unknown type', async () => {
    stubApi([{ ...REMINDER, type: 'mystery', data: {} }])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))

    expect(
      await screen.findByText(en.notifications.generic),
    ).toBeInTheDocument()
    expect(screen.queryByText('mystery')).not.toBeInTheDocument()
  })

  it('shows the empty state and no unread badge without notifications', async () => {
    stubApi([])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))

    expect(await screen.findByText(en.notifications.empty)).toBeInTheDocument()
    expect(screen.queryByText(en.notifications.markAllRead)).toBeNull()
  })

  it('shows the task and list of an assignment', async () => {
    stubApi([
      {
        ...REMINDER,
        type: 'task-assigned',
        data: { taskTitle: 'Buy milk', listTitle: 'Groceries' },
      },
    ])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))

    expect(
      await screen.findByText(
        en.notifications.assigned.replace('{task}', 'Buy milk'),
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Groceries')).toBeInTheDocument()
  })

  it('caps the unread badge at 9+', async () => {
    stubApi(
      Array.from({ length: 10 }, (_, index) => ({
        ...REMINDER,
        id: `22222222-2222-4222-8222-22222222222${index}`,
      })),
    )
    renderBell()

    expect(await screen.findByText('9+')).toBeInTheDocument()
  })

  it('shows the exact unread count under the cap', async () => {
    stubApi([REMINDER])
    renderBell()

    expect(await screen.findByText('1')).toBeInTheDocument()
  })

  it('marks everything read from the header action', async () => {
    const fetchMock = stubApi([REMINDER])
    renderBell()
    await screen.findByText('1')

    fireEvent.click(screen.getByLabelText(en.notifications.open))
    fireEvent.click(screen.getByText(en.notifications.markAllRead))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/notifications/read',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
  })

  it('marks one unread notification read when clicked', async () => {
    const fetchMock = stubApi([REMINDER])
    renderBell()
    await screen.findByText('1')

    fireEvent.click(screen.getByLabelText(en.notifications.open))
    fireEvent.click(await screen.findByText('Reminder: Dentist'))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/v1/notifications/${REMINDER.id}/read`,
        expect.objectContaining({ method: 'POST' }),
      ),
    )
  })

  it('does not call the API for an already read notification', async () => {
    const fetchMock = stubApi([{ ...REMINDER, isRead: true }])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))
    fireEvent.click(await screen.findByText('Reminder: Dentist'))

    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/read')),
    ).toHaveLength(0)
  })

  it('closes the panel from the backdrop and toggles with the bell', async () => {
    stubApi([REMINDER])
    const { container } = renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))
    expect(await screen.findByText(en.notifications.title)).toBeInTheDocument()

    fireEvent.click(container.querySelector('.fixed.inset-0') as HTMLElement)
    expect(screen.queryByText(en.notifications.title)).toBeNull()

    fireEvent.click(screen.getByLabelText(en.notifications.open))
    fireEvent.click(screen.getByLabelText(en.notifications.open))
    expect(screen.queryByText(en.notifications.title)).toBeNull()
  })

  it('omits the subtitle for an unparseable event time', async () => {
    stubApi([
      { ...REMINDER, data: { title: 'Dentist', startsAt: 'not-a-date' } },
    ])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))

    expect(await screen.findByText('Reminder: Dentist')).toBeInTheDocument()
    expect(screen.queryByText(/Jul/)).toBeNull()
  })

  it('omits the subtitle for a reminder without a start time', async () => {
    stubApi([{ ...REMINDER, data: { title: 'Dentist' } }])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))

    expect(await screen.findByText('Reminder: Dentist')).toBeInTheDocument()
  })

  it('renders an empty relative time for an invalid creation date', async () => {
    stubApi([{ ...REMINDER, createdAt: 'garbage' }])
    renderBell()

    fireEvent.click(screen.getByLabelText(en.notifications.open))

    expect(await screen.findByText('Reminder: Dentist')).toBeInTheDocument()
  })

  describe('relative time', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      vi.setSystemTime(new Date('2026-07-28T18:00:00.000Z'))
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it.each([
      ['2026-07-28T17:59:30.000Z', /30 seconds ago/],
      ['2026-07-28T17:15:00.000Z', /45 minutes ago/],
      ['2026-07-28T15:00:00.000Z', /3 hours ago/],
      ['2026-07-26T18:00:00.000Z', /2 days ago/],
    ])('formats %s', async (createdAt, expected) => {
      stubApi([{ ...REMINDER, createdAt }])
      renderBell()

      fireEvent.click(screen.getByLabelText(en.notifications.open))

      expect(await screen.findByText(expected)).toBeInTheDocument()
    })
  })
})
