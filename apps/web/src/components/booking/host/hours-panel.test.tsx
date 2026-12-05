import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { BookingSetupView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { HoursPanel } from '@/components/booking/host/hours-panel'
import { weekdayLabels } from '@/components/recurring-task-form'

const weekly = {
  mutate: vi.fn(),
  reset: vi.fn(),
  isPending: false,
  isSuccess: false,
  error: null as unknown,
}
const override = { mutate: vi.fn(), isPending: false, error: null as unknown }
const remove = {
  mutate: vi.fn(),
  isPending: false,
  variables: undefined as string | undefined,
}

vi.mock('@/lib/api/use-booking', () => ({
  useSetAvailability: () => weekly,
  useSetAvailabilityOverride: () => override,
  useDeleteAvailabilityOverride: () => remove,
}))

const en = getMessages('en')
const t = en.bookingHost
const MON = weekdayLabels('en')[1]!

const SETUP: BookingSetupView = {
  page: null,
  services: [],
  weekly: [
    { weekday: 1, startMinute: 540, endMinute: 1020 },
    { weekday: 2, startMinute: 540, endMinute: 720 },
    { weekday: 2, startMinute: 780, endMinute: 1020 },
  ],
  overrides: [],
}

function renderPanel(setup: Partial<BookingSetupView> = {}) {
  render(
    <MessagesProvider locale="en" messages={en}>
      <HoursPanel setup={{ ...SETUP, ...setup }} timeZone="America/Sao_Paulo" />
    </MessagesProvider>,
  )
}

describe('HoursPanel weekly hours', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    weekly.isPending = false
    weekly.isSuccess = false
    weekly.error = null
    override.isPending = false
    override.error = null
    remove.isPending = false
    remove.variables = undefined
  })

  it('shows the saved hours and the zone they are in', () => {
    renderPanel()

    expect(
      screen.getByText(
        t.hours.timezoneNote.replace('{zone}', 'America/Sao_Paulo'),
      ),
    ).toBeInTheDocument()
    expect(screen.getByLabelText(`${MON} ${t.hours.from}`)).toHaveValue('09:00')
    expect(
      screen.getAllByLabelText(`${weekdayLabels('en')[2]} ${t.hours.to}`),
    ).toHaveLength(2)
  })

  it('saves the week as minutes', () => {
    renderPanel()

    fireEvent.click(screen.getByRole('button', { name: t.save }))

    const { weekly: sent } = weekly.mutate.mock.calls[0]![0]
    expect(sent).toContainEqual({
      weekday: 1,
      startMinute: 540,
      endMinute: 1020,
    })
    expect(sent).toContainEqual({
      weekday: 2,
      startMinute: 780,
      endMinute: 1020,
    })
    expect(sent).toHaveLength(3)
  })

  it('does not save and flags the day when the end is before the start', () => {
    renderPanel()
    fireEvent.change(screen.getByLabelText(`${MON} ${t.hours.from}`), {
      target: { value: '18:00' },
    })

    fireEvent.click(screen.getByRole('button', { name: t.save }))

    expect(weekly.mutate).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(
      t.hours.invalidDay.replace('{day}', MON),
    )
  })

  it('clears the flag on the next valid save', () => {
    renderPanel()
    fireEvent.change(screen.getByLabelText(`${MON} ${t.hours.from}`), {
      target: { value: '18:00' },
    })
    fireEvent.click(screen.getByRole('button', { name: t.save }))
    fireEvent.change(screen.getByLabelText(`${MON} ${t.hours.from}`), {
      target: { value: '08:00' },
    })

    fireEvent.click(screen.getByRole('button', { name: t.save }))

    expect(weekly.mutate).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('resets a stale result when the hours are edited', () => {
    renderPanel()

    fireEvent.click(screen.getByLabelText(MON))

    expect(weekly.reset).toHaveBeenCalled()
  })

  it('confirms a save and shows a server error', () => {
    weekly.isSuccess = true
    weekly.error = new Error('Server said no')

    renderPanel()

    expect(screen.getByText(t.saved)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Server said no')
  })
})

describe('HoursPanel date exceptions', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    weekly.isPending = false
    weekly.isSuccess = false
    weekly.error = null
    override.isPending = false
    override.error = null
    remove.isPending = false
    remove.variables = undefined
  })

  const OVERRIDES: BookingSetupView['overrides'] = [
    { date: '2030-12-25', windows: [] },
    { date: '2030-12-31', windows: [{ startMinute: 540, endMinute: 720 }] },
  ]

  it('says when there are none', () => {
    renderPanel()

    expect(screen.getByText(t.hours.noOverrides)).toBeInTheDocument()
  })

  it('lists closed days and shortened days', () => {
    renderPanel({ overrides: OVERRIDES })

    expect(screen.queryByText(t.hours.noOverrides)).not.toBeInTheDocument()
    expect(screen.getByText('Wed, Dec 25, 2030')).toBeInTheDocument()
    expect(screen.getByText('09:00 - 12:00')).toBeInTheDocument()
    expect(screen.getAllByText(t.hours.closedAllDay).length).toBeGreaterThan(1)
  })

  it('removes an exception', () => {
    renderPanel({ overrides: OVERRIDES })

    fireEvent.click(
      screen.getByRole('button', {
        name: `${t.hours.removeOverride} 2030-12-31`,
      }),
    )

    expect(remove.mutate).toHaveBeenCalledWith('2030-12-31')
  })

  it('locks only the exception being removed', () => {
    remove.isPending = true
    remove.variables = '2030-12-25'
    renderPanel({ overrides: OVERRIDES })

    expect(
      screen.getByRole('button', {
        name: `${t.hours.removeOverride} 2030-12-25`,
      }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', {
        name: `${t.hours.removeOverride} 2030-12-31`,
      }),
    ).toBeEnabled()
  })

  it('cannot add before a date is chosen', () => {
    renderPanel()

    expect(
      screen.getByRole('button', { name: t.hours.addOverride }),
    ).toBeDisabled()
  })

  it('adds a closed day and clears the date once saved', () => {
    override.mutate.mockImplementation((_input, options) => options.onSuccess())
    renderPanel()
    fireEvent.change(screen.getByLabelText(t.hours.date), {
      target: { value: '2030-05-01' },
    })

    fireEvent.click(screen.getByRole('button', { name: t.hours.addOverride }))

    expect(override.mutate.mock.calls[0]![0]).toEqual({
      date: '2030-05-01',
      windows: [],
    })
    expect(screen.getByLabelText(t.hours.date)).toHaveValue('')
  })

  it('adds a day with its own hours', () => {
    renderPanel()
    fireEvent.change(screen.getByLabelText(t.hours.date), {
      target: { value: '2030-05-01' },
    })
    fireEvent.click(screen.getByLabelText(t.hours.closedAllDay))
    fireEvent.change(screen.getByLabelText(`2030-05-01 ${t.hours.to}`), {
      target: { value: '13:00' },
    })

    fireEvent.click(screen.getByRole('button', { name: t.hours.addOverride }))

    expect(override.mutate.mock.calls[0]![0]).toEqual({
      date: '2030-05-01',
      windows: [{ startMinute: 540, endMinute: 780 }],
    })
  })

  it('refuses an open day whose hours are invalid', () => {
    renderPanel()
    fireEvent.change(screen.getByLabelText(t.hours.date), {
      target: { value: '2030-05-01' },
    })
    fireEvent.click(screen.getByLabelText(t.hours.closedAllDay))
    fireEvent.change(screen.getByLabelText(`2030-05-01 ${t.hours.from}`), {
      target: { value: '13:00' },
    })

    fireEvent.click(screen.getByRole('button', { name: t.hours.addOverride }))

    expect(override.mutate).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(
      t.hours.invalidDay.replace('{day}', '2030-05-01'),
    )
  })

  it('refuses an open day with no hours at all', () => {
    renderPanel()
    fireEvent.change(screen.getByLabelText(t.hours.date), {
      target: { value: '2030-05-01' },
    })
    fireEvent.click(screen.getByLabelText(t.hours.closedAllDay))
    fireEvent.click(
      screen.getByRole('button', {
        name: `${t.hours.removeWindow} 2030-05-01`,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: t.hours.addOverride }))

    expect(override.mutate).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('shows the server error of the exception form', () => {
    override.error = new Error('Date is in the past')

    renderPanel()

    expect(screen.getByRole('alert')).toHaveTextContent('Date is in the past')
  })
})
