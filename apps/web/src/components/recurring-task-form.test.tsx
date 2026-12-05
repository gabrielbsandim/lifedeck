import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import {
  RecurringTaskForm,
  weekdayLabels,
} from '@/components/recurring-task-form'

vi.mock('@/lib/api/dates', () => ({ todayIso: () => '2026-12-05' }))

const t = getMessages('en').recurring

function renderForm(
  props: Partial<Parameters<typeof RecurringTaskForm>[0]> = {},
) {
  const onSubmit = vi.fn()
  render(
    <MessagesProvider locale="en" messages={getMessages('en')}>
      <RecurringTaskForm {...props} onSubmit={props.onSubmit ?? onSubmit} />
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

describe('weekdayLabels', () => {
  it('starts on Sunday and has seven short names', () => {
    const labels = weekdayLabels('en')

    expect(labels).toHaveLength(7)
    expect(labels[0]).toBe('Sun')
    expect(labels[6]).toBe('Sat')
  })
})

describe('RecurringTaskForm', () => {
  it('cannot be saved without a title', () => {
    const { onSubmit } = renderForm()

    expect(screen.getByRole('button', { name: t.save })).toBeDisabled()

    typeTitle('   ')
    fireEvent.submit(screen.getByLabelText(t.titlePlaceholder).closest('form')!)

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits a daily rule starting today by default', () => {
    const { onSubmit } = renderForm()

    typeTitle('  Water plants ')
    save()

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Water plants',
      rule: { freq: 'daily', interval: 1, startDate: '2026-12-05' },
    })
  })

  it('disables saving while pending', () => {
    renderForm({ isPending: true })
    typeTitle('Water plants')

    expect(screen.getByRole('button', { name: t.save })).toBeDisabled()
  })

  it('steps the interval but never below one', () => {
    const { onSubmit } = renderForm()
    typeTitle('Task')

    fireEvent.click(screen.getByRole('button', { name: '-' }))
    expect(screen.getByText('1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+' }))
    fireEvent.click(screen.getByRole('button', { name: '+' }))
    fireEvent.click(screen.getByRole('button', { name: '-' }))
    expect(screen.getByText('2')).toBeInTheDocument()

    save()

    expect(onSubmit.mock.calls[0]![0].rule.interval).toBe(2)
  })

  it('picks weekdays for a weekly rule, sorted, and can unpick them', () => {
    const { onSubmit } = renderForm()
    const labels = weekdayLabels('en')
    typeTitle('Gym')

    fireEvent.click(screen.getByRole('button', { name: t.weekly }))
    fireEvent.click(screen.getByRole('button', { name: labels[5]! }))
    fireEvent.click(screen.getByRole('button', { name: labels[1]! }))
    fireEvent.click(screen.getByRole('button', { name: labels[3]! }))
    fireEvent.click(screen.getByRole('button', { name: labels[3]! }))
    expect(screen.getByRole('button', { name: labels[1]! })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    save()

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Gym',
      rule: {
        freq: 'weekly',
        interval: 1,
        startDate: '2026-12-05',
        byWeekday: [1, 5],
      },
    })
  })

  it('omits weekdays for a weekly rule with none picked', () => {
    const { onSubmit } = renderForm()
    typeTitle('Gym')

    fireEvent.click(screen.getByRole('button', { name: t.weekly }))
    save()

    expect(onSubmit.mock.calls[0]![0].rule).not.toHaveProperty('byWeekday')
  })

  it('submits a monthly rule with the day of the month', () => {
    const { onSubmit } = renderForm()
    typeTitle('Rent')

    fireEvent.click(screen.getByRole('button', { name: t.monthly }))
    fireEvent.change(screen.getByLabelText(t.monthday), {
      target: { value: '15' },
    })
    save()

    expect(onSubmit.mock.calls[0]![0].rule).toEqual({
      freq: 'monthly',
      interval: 1,
      startDate: '2026-12-05',
      byMonthday: 15,
    })
  })

  it('falls back to day one for an invalid day of the month', () => {
    const { onSubmit } = renderForm()
    typeTitle('Rent')

    fireEvent.click(screen.getByRole('button', { name: t.monthly }))
    fireEvent.change(screen.getByLabelText(t.monthday), {
      target: { value: '15' },
    })
    fireEvent.change(screen.getByLabelText(t.monthday), {
      target: { value: '' },
    })
    save()

    expect(onSubmit.mock.calls[0]![0].rule.byMonthday).toBe(1)
  })

  it('submits the start and end dates', () => {
    const { onSubmit } = renderForm()
    typeTitle('Course')

    fireEvent.change(screen.getByLabelText(t.startDate), {
      target: { value: '2026-12-10' },
    })
    fireEvent.change(screen.getByLabelText(t.until), {
      target: { value: '2027-01-10' },
    })
    save()

    expect(onSubmit.mock.calls[0]![0].rule).toEqual({
      freq: 'daily',
      interval: 1,
      startDate: '2026-12-10',
      until: '2027-01-10',
    })
  })

  it('prefills from an existing definition', () => {
    const { onSubmit } = renderForm({
      initial: {
        title: 'Existing',
        rule: {
          freq: 'weekly',
          interval: 2,
          startDate: '2026-11-01',
          byWeekday: [2],
          until: '2027-02-01',
        },
      },
    })

    expect(screen.getByLabelText(t.titlePlaceholder)).toHaveValue('Existing')
    expect(screen.getByLabelText(t.until)).toHaveValue('2027-02-01')

    save()

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Existing',
      rule: {
        freq: 'weekly',
        interval: 2,
        startDate: '2026-11-01',
        byWeekday: [2],
        until: '2027-02-01',
      },
    })
  })

  it('prefills a monthly day', () => {
    renderForm({
      initial: {
        title: 'Rent',
        rule: {
          freq: 'monthly',
          interval: 1,
          startDate: '2026-11-01',
          byMonthday: 7,
        },
      },
    })

    expect(screen.getByLabelText(t.monthday)).toHaveValue(7)
  })

  it('shows Cancel only when a handler is given', () => {
    const onCancel = vi.fn()
    const { unmount } = render(
      <MessagesProvider locale="en" messages={getMessages('en')}>
        <RecurringTaskForm onSubmit={vi.fn()} onCancel={onCancel} />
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
