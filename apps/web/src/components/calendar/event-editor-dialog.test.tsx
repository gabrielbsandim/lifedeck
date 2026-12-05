import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { CalendarEventView } from '@lifedeck/application'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { EventEditorDialog } from '@/components/calendar/event-editor-dialog'

type Mutation = { mutate: ReturnType<typeof vi.fn>; isPending: boolean }

const hooks: Record<string, Mutation> = {}
const fresh = (): Mutation => ({ mutate: vi.fn(), isPending: false })

vi.mock('@/lib/api/use-calendar-events', () => ({
  useCreateCalendarEvent: () => hooks.create,
  useUpdateCalendarEvent: () => hooks.update,
  useDeleteCalendarEvent: () => hooks.remove,
  useUpdateCalendarOccurrence: () => hooks.updateOccurrence,
  useDeleteCalendarOccurrence: () => hooks.removeOccurrence,
}))

const en = getMessages('en')
const t = en.calendar

const EVENT: CalendarEventView = {
  id: 'e1',
  ownerId: '00000000-0000-4000-8000-000000000001',
  title: 'Dentist',
  description: 'Bring the x-ray',
  location: 'Rua Augusta 10',
  startsAt: '2026-12-07T13:00:00.000Z',
  endsAt: '2026-12-07T14:00:00.000Z',
  allDay: false,
  reminders: [30, 10],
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

const SERIES: CalendarEventView = {
  ...EVENT,
  id: 'series-1::2026-12-07T13:00:00.000Z',
  recurring: true,
  seriesId: 'series-1',
  occurrenceStart: '2026-12-07T13:00:00.000Z',
  source: 'google',
}

function editor(event: CalendarEventView | null) {
  const onClose = vi.fn()
  render(
    <MessagesProvider locale="en" messages={en}>
      <EventEditorDialog
        open
        onClose={onClose}
        range={{ from: '2026-12-06', to: '2026-12-13' } as never}
        event={event}
        defaultDay="2026-12-08"
      />
    </MessagesProvider>,
  )
  return { onClose }
}

const button = (name: string) => screen.getByRole('button', { name })
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const local = (value: string) => new Date(value).toISOString()

beforeEach(() => {
  vi.resetAllMocks()
  for (const key of [
    'create',
    'update',
    'remove',
    'updateOccurrence',
    'removeOccurrence',
  ]) {
    hooks[key] = fresh()
  }
})

describe('EventEditorDialog', () => {
  it('creates an event on the default day with sorted reminders', () => {
    hooks.create!.mutate.mockImplementation((_, options) => options.onSuccess())
    const { onClose } = editor(null)

    expect(screen.getByText(t.newEvent)).toBeInTheDocument()
    expect(button(t.save)).toBeDisabled()
    expect(screen.queryByRole('button', { name: t.delete })).toBeNull()
    change(t.title, '  Lunch  ')
    change(t.endsAt, '2026-12-08T11:30')
    fireEvent.click(button('1d'))
    fireEvent.click(button(t.atStart))
    fireEvent.click(button('1h'))
    fireEvent.click(button('1h'))
    fireEvent.click(screen.getByRole('switch', { name: t.allDay }))
    fireEvent.click(button(t.save))

    expect(hooks.create!.mutate).toHaveBeenCalledWith(
      {
        title: 'Lunch',
        startsAt: local('2026-12-08T09:00'),
        endsAt: local('2026-12-08T11:30'),
        allDay: true,
        reminders: [0, 1440],
        location: null,
        description: null,
      },
      { onSuccess: onClose },
    )
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('edits a plain event in place, keeping its times', () => {
    editor(EVENT)

    expect(screen.getByText(t.editEvent)).toBeInTheDocument()
    expect(button('30m')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText(t.applyTo)).toBeNull()
    change(t.location, ' Clinic ')
    change(t.description, ' ')
    fireEvent.click(button(t.save))

    expect(hooks.update!.mutate).toHaveBeenCalledWith(
      {
        id: 'e1',
        input: {
          title: 'Dentist',
          startsAt: EVENT.startsAt,
          endsAt: EVENT.endsAt,
          allDay: false,
          reminders: [10, 30],
          location: 'Clinic',
          description: null,
        },
      },
      expect.any(Object),
    )
  })

  it('shows an all day event on its UTC date', () => {
    editor({
      ...EVENT,
      allDay: true,
      startsAt: '2026-12-09T00:00:00.000Z',
      endsAt: '2026-12-10T00:00:00.000Z',
    })

    expect(screen.getByLabelText(t.startsAt)).toHaveValue('2026-12-09T00:00')
    expect(screen.getByLabelText(t.endsAt)).toHaveValue('2026-12-10T00:00')
  })

  it('deletes a local event', () => {
    editor(EVENT)
    fireEvent.click(button(t.delete))
    expect(hooks.remove!.mutate).toHaveBeenCalledWith('e1', expect.any(Object))
  })

  it('offers no delete for a plain synced event', () => {
    editor({ ...EVENT, source: 'google' })

    expect(screen.queryByRole('button', { name: t.delete })).toBeNull()
  })

  it('changes and deletes only this occurrence of a series by default', () => {
    editor(SERIES)

    expect(button(t.thisEvent)).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button(t.save))
    fireEvent.click(button(t.delete))

    expect(hooks.updateOccurrence!.mutate).toHaveBeenCalledWith(
      {
        seriesId: 'series-1',
        input: expect.objectContaining({
          occurrenceStart: SERIES.occurrenceStart,
        }),
      },
      expect.any(Object),
    )
    expect(hooks.removeOccurrence!.mutate).toHaveBeenCalledWith(
      { seriesId: 'series-1', occurrenceStart: SERIES.occurrenceStart },
      expect.any(Object),
    )
  })

  it('changes and deletes the whole series when asked', () => {
    editor(SERIES)

    fireEvent.click(button(t.allEvents))
    fireEvent.click(button(t.save))
    fireEvent.click(button(t.delete))

    expect(hooks.update!.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'series-1' }),
      expect.any(Object),
    )
    expect(hooks.remove!.mutate).toHaveBeenCalledWith(
      'series-1',
      expect.any(Object),
    )
  })

  it('falls back to the event id for a recurring event without a series link', () => {
    editor({ ...SERIES, seriesId: null, occurrenceStart: null, id: 'master' })

    fireEvent.click(button(t.save))

    expect(hooks.update!.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'master' }),
      expect.any(Object),
    )
  })

  it('holds both actions while a change is saving', () => {
    hooks.removeOccurrence!.isPending = true
    editor(SERIES)

    const disabled = screen
      .getAllByRole('button')
      .filter(node => node.hasAttribute('disabled'))
    expect(disabled.map(node => node.getAttribute('type'))).toEqual([
      'submit',
      'button',
    ])
  })
})
