import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { weekdayLabels } from '@/components/recurring-task-form'
import {
  WeeklyHoursEditor,
  WindowRows,
} from '@/components/booking/host/weekly-hours-editor'
import {
  DEFAULT_WEEKLY,
  weeklyToDraft,
  type WeekDraft,
} from '@/lib/booking/host'

const t = getMessages('en').bookingHost.hours
const labels = weekdayLabels('en')
const MON = labels[1]!
const SUN = labels[0]!

function renderEditor(
  draft: WeekDraft = weeklyToDraft(DEFAULT_WEEKLY),
  invalidDay: number | null = null,
) {
  const onChange = vi.fn()
  render(
    <WeeklyHoursEditor
      draft={draft}
      onChange={onChange}
      invalidDay={invalidDay}
      locale="en"
      t={t}
    />,
  )
  return onChange
}

describe('WeeklyHoursEditor', () => {
  it('lists the week Monday first with open and closed days', () => {
    renderEditor()

    const boxes = screen.getAllByRole('checkbox')
    expect(boxes.map(box => box.parentElement?.textContent)).toEqual([
      labels[1],
      labels[2],
      labels[3],
      labels[4],
      labels[5],
      labels[6],
      labels[0],
    ])
    expect(screen.getByLabelText(MON)).toBeChecked()
    expect(screen.getByLabelText(SUN)).not.toBeChecked()
    expect(screen.getAllByText(t.closed)).toHaveLength(2)
    expect(screen.getByLabelText(`${MON} ${t.from}`)).toHaveValue('09:00')
    expect(screen.getByLabelText(`${MON} ${t.to}`)).toHaveValue('17:00')
  })

  it('opens a closed day with a default window', () => {
    const draft = weeklyToDraft(DEFAULT_WEEKLY)
    const onChange = renderEditor(draft)

    fireEvent.click(screen.getByLabelText(SUN))

    const next = onChange.mock.calls[0]![0] as WeekDraft
    expect(next[0]).toEqual([{ start: '09:00', end: '17:00' }])
    expect(next[1]).toEqual(draft[1])
  })

  it('closes an open day', () => {
    const onChange = renderEditor()

    fireEvent.click(screen.getByLabelText(MON))

    expect((onChange.mock.calls[0]![0] as WeekDraft)[1]).toEqual([])
  })

  it('edits the start of a window', () => {
    const onChange = renderEditor()

    fireEvent.change(screen.getByLabelText(`${MON} ${t.from}`), {
      target: { value: '08:30' },
    })

    expect((onChange.mock.calls[0]![0] as WeekDraft)[1]).toEqual([
      { start: '08:30', end: '17:00' },
    ])
  })

  it('flags the day that failed validation', () => {
    renderEditor(weeklyToDraft(DEFAULT_WEEKLY), 1)

    expect(screen.getByRole('alert')).toHaveTextContent(
      t.invalidDay.replace('{day}', MON),
    )
  })

  it('shows no alert when every day is valid', () => {
    renderEditor()

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('WindowRows', () => {
  function renderRows(windows = [{ start: '09:00', end: '12:00' }]) {
    const onChange = vi.fn()
    render(
      <WindowRows windows={windows} onChange={onChange} t={t} dayLabel="Mon" />,
    )
    return onChange
  }

  it('edits the end of the matching window only', () => {
    const onChange = renderRows([
      { start: '09:00', end: '12:00' },
      { start: '13:00', end: '17:00' },
    ])

    fireEvent.change(screen.getAllByLabelText(`Mon ${t.to}`)[1]!, {
      target: { value: '18:00' },
    })

    expect(onChange).toHaveBeenCalledWith([
      { start: '09:00', end: '12:00' },
      { start: '13:00', end: '18:00' },
    ])
  })

  it('removes a window', () => {
    const onChange = renderRows([
      { start: '09:00', end: '12:00' },
      { start: '13:00', end: '17:00' },
    ])

    fireEvent.click(screen.getAllByLabelText(`${t.removeWindow} Mon`)[0]!)

    expect(onChange).toHaveBeenCalledWith([{ start: '13:00', end: '17:00' }])
  })

  it('appends a default window', () => {
    const onChange = renderRows()

    fireEvent.click(screen.getByRole('button', { name: `+ ${t.addWindow}` }))

    expect(onChange).toHaveBeenCalledWith([
      { start: '09:00', end: '12:00' },
      { start: '09:00', end: '17:00' },
    ])
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})
