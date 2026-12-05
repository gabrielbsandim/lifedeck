import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { weekdayOptions } from '@lifedeck/client'
import type { SeriesPreviewView } from '@lifedeck/application'
import {
  RepeatFields,
  SeriesDates,
  type RepeatDraft,
} from '@/components/booking/repeat-fields'
import { formatSlotMoment } from '@/lib/booking/slot-days'

const LABELS = { weekdays: 'On', count: 'Sessions' }
const days = weekdayOptions('en')
const labelOf = (value: number) => days.find(day => day.value === value)!.label

function renderFields(
  value: RepeatDraft,
  extra: Partial<Parameters<typeof RepeatFields>[0]> = {},
) {
  const onChange = vi.fn()
  render(
    <RepeatFields
      value={value}
      onChange={onChange}
      max={5}
      locale="en"
      labels={LABELS}
      {...extra}
    />,
  )
  return onChange
}

describe('RepeatFields', () => {
  it('checks the chosen weekdays and offers 2 up to the maximum sessions', () => {
    renderFields({ weekdays: [3], count: 3 })

    expect(screen.getByLabelText(labelOf(3))).toBeChecked()
    expect(screen.getByLabelText(labelOf(4))).not.toBeChecked()
    const options = screen
      .getAllByRole('option')
      .map(option => option.textContent)
    expect(options).toEqual(['2', '3', '4', '5'])
    expect(screen.getByLabelText(LABELS.count)).toHaveValue('3')
  })

  it('adds a weekday in order when it is ticked', () => {
    const onChange = renderFields({ weekdays: [5], count: 4 })

    fireEvent.click(screen.getByLabelText(labelOf(2)))

    expect(onChange).toHaveBeenCalledWith({ weekdays: [2, 5], count: 4 })
  })

  it('removes a weekday that is unticked', () => {
    const onChange = renderFields({ weekdays: [2, 5], count: 4 })

    fireEvent.click(screen.getByLabelText(labelOf(5)))

    expect(onChange).toHaveBeenCalledWith({ weekdays: [2], count: 4 })
  })

  it('keeps the first session weekday ticked and locked', () => {
    renderFields({ weekdays: [], count: 4 }, { fixedWeekday: 1 })

    const monday = screen.getByLabelText(labelOf(1))
    expect(monday).toBeChecked()
    expect(monday).toBeDisabled()
    expect(screen.getByLabelText(labelOf(2))).toBeEnabled()
  })

  it('reports a new session count as a number', () => {
    const onChange = renderFields({ weekdays: [1], count: 4 })

    fireEvent.change(screen.getByLabelText(LABELS.count), {
      target: { value: '5' },
    })

    expect(onChange).toHaveBeenCalledWith({ weekdays: [1], count: 5 })
  })
})

describe('SeriesDates', () => {
  const preview: SeriesPreviewView = {
    occurrences: [
      {
        startsAt: '2030-03-04T10:00:00.000Z',
        endsAt: '2030-03-04T11:00:00.000Z',
        open: true,
      },
      {
        startsAt: '2030-03-11T10:00:00.000Z',
        endsAt: '2030-03-11T11:00:00.000Z',
        open: false,
      },
    ],
  }

  it('lists every occurrence in the viewer zone and labels the taken one', () => {
    render(
      <SeriesDates
        preview={preview}
        locale="en"
        timeZone="UTC"
        takenLabel="taken"
      />,
    )

    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent(
      formatSlotMoment(preview.occurrences[0]!.startsAt, 'en', 'UTC'),
    )
    expect(items[0]).not.toHaveTextContent('taken')
    expect(items[1]).toHaveTextContent(/\(taken\)$/)
  })

  it('does not label a taken date when no label is given', () => {
    render(<SeriesDates preview={preview} locale="en" timeZone="UTC" />)

    expect(screen.getAllByRole('listitem')[1]).not.toHaveTextContent('(')
  })
})
