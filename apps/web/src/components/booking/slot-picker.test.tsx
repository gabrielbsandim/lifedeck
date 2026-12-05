import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { BookableSlotView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { SlotPicker } from '@/components/booking/slot-picker'
import { formatSlotDay, formatSlotTime } from '@/lib/booking/slot-days'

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
  })

  it('asks for the slots of the service in a seven day window', () => {
    answer({ isSuccess: true, data: [] })

    renderPicker()

    const [slug, query] = usePublicSlots.mock.calls[0]!
    expect(slug).toBe('ana')
    expect(query.serviceId).toBe('svc-1')
    expect(Date.parse(query.to) - Date.parse(query.from)).toBe(7 * 86_400_000)
  })

  it('shows a placeholder while the slots load and no times yet', () => {
    answer({ isPending: true })

    renderPicker()

    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByText(t.noSlots)).not.toBeInTheDocument()
  })

  it('says so when the window has no open time', () => {
    answer({ isSuccess: true, data: [] })

    renderPicker()

    expect(screen.getByText(t.noSlots)).toBeInTheDocument()
    expect(screen.queryByText(t.pickTime)).not.toBeInTheDocument()
  })

  it('opens on the first day and lists its times', () => {
    answer({ isSuccess: true, data: [MONDAY_9, MONDAY_10, TUESDAY_9] })

    renderPicker()

    const tabs = screen.getAllByRole('tab')
    expect(tabs).toHaveLength(2)
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[0]).toHaveTextContent(formatSlotDay('2030-03-04', 'en'))
    expect(screen.getByText(t.pickTime)).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: formatSlotTime(MONDAY_10.startsAt, 'en', 'UTC'),
      }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(2)
  })

  it('switches the times when another day is picked', () => {
    answer({ isSuccess: true, data: [MONDAY_9, MONDAY_10, TUESDAY_9] })
    renderPicker()

    fireEvent.click(screen.getAllByRole('tab')[1]!)

    expect(screen.getAllByRole('tab')[1]).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(1)
  })

  it('reports the slot a person taps', () => {
    answer({ isSuccess: true, data: [MONDAY_9, MONDAY_10] })
    const { onSelect } = renderPicker()

    fireEvent.click(
      screen.getByRole('button', {
        name: formatSlotTime(MONDAY_10.startsAt, 'en', 'UTC'),
      }),
    )

    expect(onSelect).toHaveBeenCalledWith(MONDAY_10)
  })

  it('marks the selected slot as pressed', () => {
    answer({ isSuccess: true, data: [MONDAY_9, MONDAY_10] })

    renderPicker({ selected: MONDAY_9.startsAt })

    expect(
      screen.getByRole('button', {
        name: formatSlotTime(MONDAY_9.startsAt, 'en', 'UTC'),
      }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('button', {
        name: formatSlotTime(MONDAY_10.startsAt, 'en', 'UTC'),
      }),
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('groups the times by day in the chosen zone', () => {
    answer({
      isSuccess: true,
      data: [slot('2030-03-04T23:30:00.000Z')],
    })

    renderPicker({ timeZone: 'Asia/Tokyo' })

    expect(screen.getByRole('tab')).toHaveTextContent(
      formatSlotDay('2030-03-05', 'en'),
    )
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

    renderPicker({ timeZone: 'Etc/Custom_Zone' })

    const select = screen.getByLabelText(t.timezone)
    expect(select).toHaveValue('Etc/Custom_Zone')
    expect(
      within(select).getByRole('option', { name: 'Etc/Custom Zone' }),
    ).toBeInTheDocument()
  })

  it('pages to later days and back, and resets the picked day', () => {
    answer({ isSuccess: true, data: [MONDAY_9, TUESDAY_9] })
    renderPicker()
    const previous = screen.getByRole('button', { name: t.previousDays })
    const first = Date.parse(usePublicSlots.mock.calls[0]![1].from)
    expect(previous).toBeDisabled()
    fireEvent.click(screen.getAllByRole('tab')[1]!)

    fireEvent.click(screen.getByRole('button', { name: t.nextDays }))

    const later = Date.parse(usePublicSlots.mock.lastCall![1].from)
    expect(later - first).toBe(7 * 86_400_000)
    expect(screen.getAllByRole('tab')[0]).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(previous).toBeEnabled()

    fireEvent.click(previous)

    expect(Date.parse(usePublicSlots.mock.lastCall![1].from)).toBe(first)
    expect(previous).toBeDisabled()
  })
})
