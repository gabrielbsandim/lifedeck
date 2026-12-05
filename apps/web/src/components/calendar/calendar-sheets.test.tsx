import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { CalendarEventView } from '@lifedeck/application'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { EventDetailSheet } from '@/components/calendar/event-detail-sheet'
import { FindTimeDialog } from '@/components/calendar/find-time-dialog'

type Mutation = {
  mutate: ReturnType<typeof vi.fn>
  reset: ReturnType<typeof vi.fn>
  data: unknown
  isPending: boolean
  isError: boolean
  isSuccess: boolean
}

function mutation(): Mutation {
  return {
    mutate: vi.fn(),
    reset: vi.fn(),
    data: undefined,
    isPending: false,
    isError: false,
    isSuccess: false,
  }
}

let findTime = mutation()
let book = mutation()
const useCreateCalendarEvent = vi.fn()

vi.mock('@/lib/api/use-find-time', () => ({ useFindTime: () => findTime }))
vi.mock('@/lib/api/use-calendar-events', () => ({
  useCreateCalendarEvent: (...args: unknown[]) => {
    useCreateCalendarEvent(...args)
    return book
  },
}))

const en = getMessages('en')
const t = en.calendar
const f = t.findTime

const EVENT: CalendarEventView = {
  id: 'e1',
  ownerId: '00000000-0000-4000-8000-000000000001',
  title: 'Dentist',
  description: null,
  location: 'Rua Augusta 10',
  startsAt: '2026-12-07T13:00:00.000Z',
  endsAt: '2026-12-07T14:00:00.000Z',
  allDay: false,
  reminders: [],
  recurrence: null,
  busy: true,
  conferenceUrl: null,
  recurring: false,
  seriesId: null,
  occurrenceStart: null,
  source: 'local',
  externalId: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
}

function withMessages(node: React.ReactNode) {
  return render(
    <MessagesProvider locale="en" messages={en}>
      {node}
    </MessagesProvider>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  findTime = mutation()
  book = mutation()
})

describe('EventDetailSheet', () => {
  function sheet(event: CalendarEventView, booked?: boolean) {
    const handlers = { onClose: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() }
    const view = withMessages(
      <EventDetailSheet
        event={event}
        booked={booked}
        timeZone="UTC"
        locale="en"
        {...handlers}
      />,
    )
    return { ...handlers, ...view }
  }

  it('shows the date, time range and place of a timed event', () => {
    const { onEdit, onDelete } = sheet(EVENT)

    const dialog = screen.getByRole('dialog', { name: 'Dentist' })
    expect(dialog).toHaveTextContent('Monday, December 7')
    expect(dialog).toHaveTextContent('1:00 PM – 2:00 PM')
    expect(dialog).toHaveTextContent('Rua Augusta 10')
    expect(dialog).toHaveTextContent(t.title)
    expect(screen.queryByRole('link')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: t.edit }))
    fireEvent.click(screen.getByRole('button', { name: t.delete }))
    expect(onEdit).toHaveBeenCalledOnce()
    expect(onDelete).toHaveBeenCalledOnce()
  })

  it('shows an untitled, all day synced booking and links to the bookings', () => {
    sheet(
      {
        ...EVENT,
        title: '',
        allDay: true,
        location: null,
        source: 'google',
      },
      true,
    )

    const dialog = screen.getByRole('dialog', { name: t.untitled })
    expect(dialog).toHaveTextContent(t.allDay)
    expect(dialog).toHaveTextContent(t.syncedTag)
    expect(dialog).not.toHaveTextContent('Rua Augusta')
    expect(
      screen.getByRole('link', { name: en.bookingHost.calendarBadge }),
    ).toHaveAttribute('href', '/booking')
  })

  it('closes from the scrim and Escape, but not from inside', () => {
    const { onClose, unmount } = sheet(EVENT)

    fireEvent.click(screen.getByRole('dialog'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Enter' })
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('dialog').parentElement!)
    expect(onClose).toHaveBeenCalledTimes(2)

    unmount()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('FindTimeDialog', () => {
  const range = { from: '2026-12-06', to: '2026-12-13' }

  function dialog() {
    const onClose = vi.fn()
    withMessages(
      <FindTimeDialog
        open
        onClose={onClose}
        range={range as never}
        timeZone="UTC"
        locale="en"
      />,
    )
    return { onClose }
  }

  const minutes = (count: number) => f.minutes.replace('{count}', String(count))

  it('searches the next week for the chosen duration', () => {
    vi.useFakeTimers({ now: new Date('2026-12-05T10:00:00.000Z') })
    try {
      dialog()
      expect(screen.getByRole('button', { name: minutes(60) })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      fireEvent.click(screen.getByRole('button', { name: minutes(90) }))
      fireEvent.click(screen.getByRole('button', { name: f.search }))
    } finally {
      vi.useRealTimers()
    }

    expect(findTime.reset).toHaveBeenCalledOnce()
    expect(findTime.mutate).toHaveBeenCalledWith({
      durationMin: 90,
      from: '2026-12-05T10:00:00.000Z',
      to: '2026-12-12T10:00:00.000Z',
    })
    expect(useCreateCalendarEvent).toHaveBeenCalledWith(range, {
      inlineError: true,
    })
  })

  it('holds the search while it runs and reports a failure', () => {
    findTime.isPending = true
    findTime.isError = true
    dialog()

    expect(screen.getByRole('button', { name: f.searching })).toBeDisabled()
    expect(screen.getByText(f.error)).toBeInTheDocument()
  })

  it('says when no slot is free', () => {
    findTime.isSuccess = true
    findTime.data = []
    dialog()

    expect(screen.getByText(f.noResults)).toBeInTheDocument()
    expect(screen.queryByText(f.results)).toBeNull()
  })

  it('books a free slot and closes once it is saved', () => {
    findTime.isSuccess = true
    findTime.data = [
      {
        startsAt: '2026-12-08T14:00:00.000Z',
        endsAt: '2026-12-08T15:00:00.000Z',
      },
    ]
    book.mutate.mockImplementation((_, options) => options.onSuccess())
    const { onClose } = dialog()

    expect(screen.getByText(/Tue, Dec 8/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: f.book }))

    expect(book.mutate).toHaveBeenCalledWith(
      {
        title: f.defaultTitle,
        startsAt: '2026-12-08T14:00:00.000Z',
        endsAt: '2026-12-08T15:00:00.000Z',
        reminders: [10],
      },
      { onSuccess: onClose },
    )
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('holds the slot while booking and reports a refused booking', () => {
    findTime.data = [
      {
        startsAt: '2026-12-08T14:00:00.000Z',
        endsAt: '2026-12-08T15:00:00.000Z',
      },
    ]
    book.isPending = true
    book.isError = true
    dialog()

    expect(screen.getByRole('button', { name: f.booking })).toBeDisabled()
    expect(screen.getByText(f.bookError)).toBeInTheDocument()
  })
})
