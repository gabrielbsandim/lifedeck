import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { BookableSlotView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { SlotPicker } from '@/components/booking/slot-picker'
import { formatSlotDayLong, formatSlotTime } from '@/lib/booking/slot-days'

const usePublicSlots = vi.fn()

vi.mock('@/lib/api/use-public-booking', () => ({
  usePublicSlots: (slug: string, query: unknown) => usePublicSlots(slug, query),
}))

const t = getMessages('en').booking

const slot = (startsAt: string): BookableSlotView => ({
  startsAt,
  endsAt: startsAt,
})
const MONDAY_9 = slot('2030-03-04T09:00:00.000Z')
const MONDAY_10 = slot('2030-03-04T10:00:00.000Z')
const TUESDAY_9 = slot('2030-03-05T09:00:00.000Z')
const NOW = new Date('2030-03-04T00:00:00.000Z')
const DAY = 86_400_000

const dayTab = (date: string) =>
  screen.getByRole('tab', { name: formatSlotDayLong(date, 'en') })
const timeButton = (value: BookableSlotView) =>
  screen.getByRole('button', {
    name: formatSlotTime(value.startsAt, 'en', 'UTC'),
  })

function answer(state: object) {
  usePublicSlots.mockReturnValue({
    isPending: false,
    isSuccess: false,
    data: undefined,
    ...state,
  })
}

function renderPicker(props: Partial<Parameters<typeof SlotPicker>[0]> = {}) {
  const onSelect = vi.fn()
  const onTimeZoneChange = vi.fn()
  render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <SlotPicker
        slug="ana"
        serviceId="svc-1"
        timeZone="UTC"
        onTimeZoneChange={onTimeZoneChange}
        selected={null}
        onSelect={onSelect}
        {...props}
      />
    </MessagesProvider>,
  )
  return { onSelect, onTimeZoneChange }
}

describe('SlotPicker', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks for the slots of the service from now past the seventh day', () => {
    answer({ isSuccess: true, data: [] })

    renderPicker()

    const [slug, query] = usePublicSlots.mock.calls[0]!
    expect(slug).toBe('ana')
    expect(query.serviceId).toBe('svc-1')
    expect(Date.parse(query.from)).toBe(NOW.getTime())
    expect(Date.parse(query.to) - Date.parse(query.from)).toBe(8 * DAY)
  })

  it('shows a placeholder while the slots load and no times yet', () => {
    answer({ isPending: true })

    renderPicker()

    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByText(t.noSlots)).not.toBeInTheDocument()
  })

  it('says so when the week has no open time and keeps every day shut', () => {
    answer({ isSuccess: true, data: [] })

    renderPicker()

    expect(screen.getByText(t.noSlots)).toBeInTheDocument()
    const tabs = screen.getAllByRole('tab')
    expect(tabs).toHaveLength(7)
    tabs.forEach(tab => expect(tab).toBeDisabled())
    expect(
      screen.queryByRole('region', { name: t.pickTime }),
    ).not.toBeInTheDocument()
  })

  it('lays out the whole week and opens on the first day with time', () => {
    answer({ isSuccess: true, data: [MONDAY_9, MONDAY_10, TUESDAY_9] })

    renderPicker()

    expect(screen.getAllByRole('tab')).toHaveLength(7)
    expect(screen.getByText(/Mar 4\s*–\s*10/)).toBeInTheDocument()
    expect(dayTab('2030-03-04')).toHaveAttribute('aria-selected', 'true')
    expect(dayTab('2030-03-04')).toHaveTextContent('Mon4Mar')
    expect(dayTab('2030-03-06')).toBeDisabled()
    expect(
      screen.getByRole('heading', {
        name: formatSlotDayLong('2030-03-04', 'en'),
      }),
    ).toBeInTheDocument()
    expect(timeButton(MONDAY_10)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(2)
  })

  it('switches the times when another day is picked', () => {
    answer({ isSuccess: true, data: [MONDAY_9, MONDAY_10, TUESDAY_9] })
    renderPicker()

    fireEvent.click(dayTab('2030-03-05'))

    expect(dayTab('2030-03-05')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(1)
  })

  it('splits the times of a day into morning, afternoon and evening', () => {
    answer({
      isSuccess: true,
      data: [MONDAY_9, slot('2030-03-04T13:00:00.000Z')],
    })

    renderPicker()

    expect(
      screen.getByRole('heading', { name: t.periods.morning }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: t.periods.afternoon }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: t.periods.evening }),
    ).not.toBeInTheDocument()
  })

  it('reports the slot a person taps', () => {
    answer({ isSuccess: true, data: [MONDAY_9, MONDAY_10] })
    const { onSelect } = renderPicker()

    fireEvent.click(timeButton(MONDAY_10))

    expect(onSelect).toHaveBeenCalledWith(MONDAY_10)
  })

  it('marks the selected slot as pressed', () => {
    answer({ isSuccess: true, data: [MONDAY_9, MONDAY_10] })

    renderPicker({ selected: MONDAY_9.startsAt })

    expect(timeButton(MONDAY_9)).toHaveAttribute('aria-pressed', 'true')
    expect(timeButton(MONDAY_10)).toHaveAttribute('aria-pressed', 'false')
  })

  it('groups the times by day in the chosen zone', () => {
    answer({
      isSuccess: true,
      data: [slot('2030-03-04T23:30:00.000Z')],
    })

    renderPicker({ timeZone: 'Asia/Tokyo' })

    expect(dayTab('2030-03-05')).toHaveAttribute('aria-selected', 'true')
    expect(dayTab('2030-03-04')).toBeDisabled()
  })

  it('reports a new time zone from the switcher', () => {
    answer({ isSuccess: true, data: [] })
    const { onTimeZoneChange } = renderPicker()

    fireEvent.change(screen.getByLabelText(t.timezone), {
      target: { value: 'Europe/Lisbon' },
    })

    expect(onTimeZoneChange).toHaveBeenCalledWith('Europe/Lisbon')
  })

  it('keeps a zone the browser does not list selectable', () => {
    answer({ isSuccess: true, data: [] })

    renderPicker({ timeZone: 'Etc/GMT+3' })

    const select = screen.getByLabelText(t.timezone)
    expect(select).toHaveValue('Etc/GMT+3')
    expect(
      within(select).getByRole('option', { name: 'Etc/GMT+3' }),
    ).toBeInTheDocument()
  })

  it('pages to the next week and back, and resets the picked day', () => {
    answer({ isSuccess: true, data: [MONDAY_9, TUESDAY_9] })
    renderPicker()
    const previous = screen.getByRole('button', { name: t.previousDays })
    expect(previous).toBeDisabled()
    fireEvent.click(dayTab('2030-03-05'))

    answer({ isSuccess: true, data: [slot('2030-03-12T09:00:00.000Z')] })
    fireEvent.click(screen.getByRole('button', { name: t.nextDays }))

    const later = usePublicSlots.mock.lastCall![1]
    expect(Date.parse(later.from)).toBe(NOW.getTime() + 6 * DAY)
    expect(dayTab('2030-03-12')).toHaveAttribute('aria-selected', 'true')
    expect(previous).toBeEnabled()

    answer({ isSuccess: true, data: [MONDAY_9, TUESDAY_9] })
    fireEvent.click(previous)

    expect(Date.parse(usePublicSlots.mock.lastCall![1].from)).toBe(
      NOW.getTime(),
    )
    expect(dayTab('2030-03-04')).toHaveAttribute('aria-selected', 'true')
    expect(previous).toBeDisabled()
  })
})
