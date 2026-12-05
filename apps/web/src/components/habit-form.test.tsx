import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { weekdayLabels } from '@/components/recurring-task-form'
import { HabitForm } from '@/components/habit-form'

const t = getMessages('en').habits

function renderForm(props: Partial<Parameters<typeof HabitForm>[0]> = {}) {
  const onSubmit = vi.fn()
  render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <HabitForm {...props} onSubmit={props.onSubmit ?? onSubmit} />
    </MessagesProvider>,
  )
  return { onSubmit }
}

function typeTitle(value: string) {
  fireEvent.change(screen.getByLabelText(t.titlePlaceholder), {
    target: { value },
  })
}

function save() {
  fireEvent.click(screen.getByRole('button', { name: t.save }))
}

describe('HabitForm', () => {
  it('cannot be saved without a title', () => {
    const { onSubmit } = renderForm()

    expect(screen.getByRole('button', { name: t.save })).toBeDisabled()

    fireEvent.submit(screen.getByLabelText(t.titlePlaceholder).closest('form')!)

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits a daily habit without a check-in by default', () => {
    const { onSubmit } = renderForm()

    typeTitle('  Read ')
    save()

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Read',
      cadence: { kind: 'daily' },
      checkinHour: null,
    })
  })

  it('disables saving while pending', () => {
    renderForm({ isPending: true })
    typeTitle('Read')

    expect(screen.getByRole('button', { name: t.save })).toBeDisabled()
  })

  it('requires at least one weekday for the weekdays cadence', () => {
    const { onSubmit } = renderForm()
    const labels = weekdayLabels('en')
    typeTitle('Run')

    fireEvent.click(screen.getByRole('button', { name: t.weekdays }))
    expect(screen.getByRole('button', { name: t.save })).toBeDisabled()
    fireEvent.submit(screen.getByLabelText(t.titlePlaceholder).closest('form')!)
    expect(onSubmit).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: labels[4]! }))
    fireEvent.click(screen.getByRole('button', { name: labels[2]! }))
    fireEvent.click(screen.getByRole('button', { name: labels[6]! }))
    fireEvent.click(screen.getByRole('button', { name: labels[6]! }))
    save()

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Run',
      cadence: { kind: 'weekdays', weekdays: [2, 4] },
      checkinHour: null,
    })
  })

  it('steps the weekly count between one and seven', () => {
    const { onSubmit } = renderForm()
    typeTitle('Swim')
    fireEvent.click(screen.getByRole('button', { name: t.timesPerWeek }))

    expect(screen.getByText(t.timesPerWeekUnit)).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()

    for (let i = 0; i < 6; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: '+' }))
    }
    expect(screen.getByText('7')).toBeInTheDocument()

    for (let i = 0; i < 8; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: '-' }))
    }
    expect(screen.getByText('1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+' }))
    save()

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Swim',
      cadence: { kind: 'times_per_week', count: 2 },
      checkinHour: null,
    })
  })

  it('picks and clears a check-in hour', () => {
    const { onSubmit } = renderForm()
    typeTitle('Meditate')
    const select = screen.getByLabelText(new RegExp(t.checkin))

    fireEvent.change(select, { target: { value: '8' } })
    save()
    expect(onSubmit.mock.calls[0]![0].checkinHour).toBe(8)

    fireEvent.change(select, { target: { value: '' } })
    save()
    expect(onSubmit.mock.calls[1]![0].checkinHour).toBeNull()
    expect(screen.getByText(t.checkinHint)).toBeInTheDocument()
  })

  it('prefills a weekdays habit', () => {
    const { onSubmit } = renderForm({
      initial: {
        title: 'Run',
        cadence: { kind: 'weekdays', weekdays: [1, 3] },
        checkinHour: 7,
      },
    })

    expect(screen.getByLabelText(t.titlePlaceholder)).toHaveValue('Run')
    save()

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Run',
      cadence: { kind: 'weekdays', weekdays: [1, 3] },
      checkinHour: 7,
    })
  })

  it('prefills a times-per-week habit', () => {
    renderForm({
      initial: {
        title: 'Swim',
        cadence: { kind: 'times_per_week', count: 5 },
        checkinHour: null,
      },
    })

    expect(screen.getByText('5')).toBeInTheDocument()
  })

  it('shows Cancel only when a handler is given', () => {
    const onCancel = vi.fn()
    const { unmount } = render(
      <MessagesProvider locale="en" messages={getMessages('en')}>
        <HabitForm onSubmit={vi.fn()} onCancel={onCancel} />
      </MessagesProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: t.cancel }))
    expect(onCancel).toHaveBeenCalledTimes(1)

    unmount()
    renderForm()
    expect(
      screen.queryByRole('button', { name: t.cancel }),
    ).not.toBeInTheDocument()
  })
})
