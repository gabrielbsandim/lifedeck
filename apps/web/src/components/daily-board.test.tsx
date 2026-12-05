import { Fragment } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { addDays, todayIso } from '@/lib/api/dates'
import { DailyBoard } from '@/components/daily-board'

type Row = { task: { id: string; title: string; status: string } }

const board = vi.fn()
const session = vi.fn()
const members = vi.fn()
const createTask = { mutate: vi.fn() }
const updateTask = { mutate: vi.fn() }
const deleteTask = { mutate: vi.fn() }
const reorderTasks = { mutate: vi.fn() }
const bringTask: {
  mutate: ReturnType<typeof vi.fn>
  isPending: boolean
  variables: string | undefined
} = { mutate: vi.fn(), isPending: false, variables: undefined }
let rowProps: Record<string, (...args: never[]) => void>
let onReorder: (ids: string[]) => void

vi.mock('@/lib/api/use-daily-board', () => ({
  dailyBoardKey: (date: string) => ['daily', date],
  useDailyBoard: () => board(),
  useCreateTask: () => createTask,
  useUpdateTask: () => updateTask,
  useDeleteDailyTask: () => deleteTask,
  useReorderDailyTasks: () => reorderTasks,
  useBringTaskToToday: () => bringTask,
}))
vi.mock('@/lib/api/use-share', () => ({ useMembers: () => members() }))
vi.mock('@/lib/api/use-session', () => ({ useSession: () => session() }))
vi.mock('@/components/share-dialog', () => ({
  ShareDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? (
      <button type="button" onClick={onClose}>
        share dialog
      </button>
    ) : null,
}))
vi.mock('@/components/notification-bell', () => ({
  NotificationBell: () => <span>bell</span>,
}))
vi.mock('@/components/task-drag-list', () => ({
  TaskDragList: (props: {
    items: { id: string; title: string }[]
    onReorder: (ids: string[]) => void
    renderItem: (
      item: { id: string; title: string },
      opts: { overlay: boolean },
    ) => React.ReactNode
  }) => {
    onReorder = props.onReorder
    return (
      <ul>
        {props.items.map(item => (
          <Fragment key={item.id}>
            {props.renderItem(item, { overlay: false })}
          </Fragment>
        ))}
        {props.items.slice(0, 1).map(item => (
          <Fragment key={`overlay-${item.id}`}>
            {props.renderItem(item, { overlay: true })}
          </Fragment>
        ))}
      </ul>
    )
  },
}))
vi.mock('@/components/daily-task-row', () => {
  type RowProps = { task: { id: string; title: string } }
  function renderRow(kind: string, props: RowProps) {
    rowProps = props as never
    return (
      <li>
        {kind}:{props.task.title}
      </li>
    )
  }
  function DailyTaskRow(props: RowProps) {
    return renderRow('row', props)
  }
  function DailyTaskRowOverlay(props: RowProps) {
    return renderRow('overlay', props)
  }
  return { DailyTaskRow, DailyTaskRowOverlay }
})

const en = getMessages('en')

function task(id: string, title: string, status = 'pending') {
  return { id, title, status }
}

function boardData(tasks: object[] = [], carryOver: object[] = []) {
  return {
    isPending: false,
    isError: false,
    data: { list: { id: 'list-1' }, tasks, carryOver },
  }
}

function renderBoard(date = todayIso(), onDateChange = vi.fn()) {
  render(
    <MessagesProvider locale="en" messages={en}>
      <DailyBoard date={date} onDateChange={onDateChange} />
    </MessagesProvider>,
  )
  return onDateChange
}

function swipe(from: [number, number], to: [number, number]) {
  const section = screen.getByRole('heading').closest('section')!
  fireEvent.touchStart(section, {
    touches: [{ clientX: from[0], clientY: from[1] }],
  })
  fireEvent.touchEnd(section, {
    changedTouches: [{ clientX: to[0], clientY: to[1] }],
  })
}

describe('DailyBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    bringTask.isPending = false
    bringTask.variables = undefined
    board.mockReturnValue(boardData())
    session.mockReturnValue({ data: { id: 'u1', displayName: 'Ana Souza' } })
    members.mockReturnValue({ data: [] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows a skeleton while loading', () => {
    board.mockReturnValue({ isPending: true })
    renderBoard()

    expect(screen.queryByRole('heading')).toBeNull()
  })

  it('offers a retry when loading fails', () => {
    const refetch = vi.fn()
    board.mockReturnValue({ isPending: false, isError: true, refetch })
    renderBoard()

    fireEvent.click(screen.getByRole('button', { name: en.common.retry }))

    expect(refetch).toHaveBeenCalled()
  })

  it.each([
    [9, 'morning'],
    [14, 'afternoon'],
    [20, 'evening'],
  ] as const)('greets by name at %i h', (hour, part) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 0, 15, hour))
    renderBoard()

    expect(screen.getByRole('heading').textContent).toBe(
      `${en.home[part]}, Ana`,
    )
  })

  it('greets without a name for an anonymous session', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 0, 15, 9))
    session.mockReturnValue({ data: null })
    renderBoard()

    expect(screen.getByRole('heading').textContent).toBe(en.home.morning)
  })

  it('navigates days with the arrows and returns to today', () => {
    const date = addDays(todayIso(), -3)
    const onDateChange = renderBoard(date)

    fireEvent.click(screen.getByRole('button', { name: en.home.previousDay }))
    expect(onDateChange).toHaveBeenLastCalledWith(addDays(date, -1))
    fireEvent.click(screen.getByRole('button', { name: en.home.nextDay }))
    expect(onDateChange).toHaveBeenLastCalledWith(addDays(date, 1))
    fireEvent.click(screen.getByRole('button', { name: en.home.goToToday }))
    expect(onDateChange).toHaveBeenLastCalledWith(todayIso())
  })

  it('hides the go-to-today button on today', () => {
    renderBoard()

    expect(screen.queryByRole('button', { name: en.home.goToToday })).toBeNull()
  })

  it('picks a date and ignores a cleared input', () => {
    const onDateChange = renderBoard('2026-01-15')
    const input = document.querySelector('input[type="date"]')!

    fireEvent.change(input, { target: { value: '2026-02-01' } })
    expect(onDateChange).toHaveBeenCalledWith('2026-02-01')

    fireEvent.change(input, { target: { value: '' } })
    expect(onDateChange).toHaveBeenCalledTimes(1)
  })

  it('opens the native picker, falling back to focus when it throws', () => {
    renderBoard('2026-01-15')
    const input = document.querySelector(
      'input[type="date"]',
    ) as HTMLInputElement
    const showPicker = vi.fn()
    Object.assign(input, { showPicker })

    fireEvent.click(screen.getByRole('button', { name: en.home.pickDate }))
    expect(showPicker).toHaveBeenCalled()

    showPicker.mockImplementation(() => {
      throw new Error('blocked')
    })
    fireEvent.click(screen.getByRole('button', { name: en.home.pickDate }))
    expect(document.activeElement).toBe(input)
  })

  it('swipes between days only on a deliberate horizontal gesture', () => {
    const onDateChange = renderBoard('2026-01-15')

    swipe([100, 100], [130, 100])
    swipe([100, 100], [200, 190])
    expect(onDateChange).not.toHaveBeenCalled()

    swipe([100, 100], [200, 100])
    expect(onDateChange).toHaveBeenLastCalledWith('2026-01-14')
    swipe([200, 100], [100, 100])
    expect(onDateChange).toHaveBeenLastCalledWith('2026-01-16')
  })

  it('ignores a touch end that has no start or no point', () => {
    const onDateChange = renderBoard('2026-01-15')
    const section = screen.getByRole('heading').closest('section')!

    fireEvent.touchEnd(section, {
      changedTouches: [{ clientX: 1, clientY: 1 }],
    })
    fireEvent.touchStart(section, { touches: [] })
    fireEvent.touchEnd(section, { changedTouches: [] })

    expect(onDateChange).not.toHaveBeenCalled()
  })

  it('shows the empty state without tasks', () => {
    renderBoard()

    expect(screen.getByText(en.task.empty)).toBeTruthy()
    expect(screen.getByText(en.home.keepGoing)).toBeTruthy()
  })

  it('lists pending tasks before completed ones with progress', () => {
    board.mockReturnValue(
      boardData([task('a', 'Done one', 'completed'), task('b', 'Open one')]),
    )
    renderBoard()

    const rows = screen.getAllByText(/^row:/).map(node => node.textContent)
    expect(rows).toEqual(['row:Open one', 'row:Done one'])
    expect(screen.getByText('50%')).toBeTruthy()
  })

  it('celebrates when everything is done', () => {
    board.mockReturnValue(boardData([task('a', 'Only', 'completed')]))
    renderBoard()

    expect(screen.getByText(en.task.allDone)).toBeTruthy()
  })

  it('adds a trimmed task, clears the field and ignores blanks', () => {
    createTask.mutate.mockImplementation((_input, options) =>
      options.onSuccess(),
    )
    renderBoard()
    const field = screen.getByLabelText(en.task.add) as HTMLInputElement

    fireEvent.change(field, { target: { value: '  ' } })
    fireEvent.submit(field.closest('form')!)
    expect(createTask.mutate).not.toHaveBeenCalled()

    fireEvent.change(field, { target: { value: ' Pay rent ' } })
    fireEvent.click(screen.getByRole('button', { name: en.task.addAction }))
    expect(createTask.mutate).toHaveBeenCalledWith(
      { listId: 'list-1', title: 'Pay rent' },
      expect.any(Object),
    )
    expect(field.value).toBe('')
  })

  it('wires row actions to the task mutations', () => {
    const open = task('b', 'Open one')
    const done = task('a', 'Done one', 'completed')
    board.mockReturnValue(boardData([open, done]))
    renderBoard()

    rowProps.onToggle!(open as never)
    expect(updateTask.mutate).toHaveBeenLastCalledWith({
      id: 'b',
      input: { status: 'completed' },
    })
    rowProps.onToggle!(done as never)
    expect(updateTask.mutate).toHaveBeenLastCalledWith({
      id: 'a',
      input: { status: 'pending' },
    })
    rowProps.onUpdate!('b' as never, { title: 'X' } as never)
    expect(updateTask.mutate).toHaveBeenLastCalledWith({
      id: 'b',
      input: { title: 'X' },
    })
    rowProps.onDelete!(open as never)
    expect(deleteTask.mutate).toHaveBeenCalledWith('b')
    onReorder(['a', 'b'])
    expect(reorderTasks.mutate).toHaveBeenCalledWith(['a', 'b'])
  })

  it('opens and closes the share dialog from both buttons', () => {
    renderBoard()

    for (const button of screen.getAllByRole('button', {
      name: en.list.share,
    })) {
      fireEvent.click(button)
      fireEvent.click(screen.getByText('share dialog'))
      expect(screen.queryByText('share dialog')).toBeNull()
    }
  })

  it('brings a carried-over task to today and disables it while pending', () => {
    const carry: Row & { fromDate: string } = {
      task: task('c', 'Late one'),
      fromDate: '2026-01-10',
    }
    board.mockReturnValue(boardData([], [carry]))
    renderBoard()

    expect(screen.getByText(en.carryOver.pendingTitle)).toBeTruthy()
    expect(
      screen.getByText(en.carryOver.broughtFrom.replace('{date}', 'Jan 10')),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.carryOver.bring }))
    expect(bringTask.mutate).toHaveBeenCalledWith('c')
  })

  it('disables the bring button of the task being moved', () => {
    bringTask.isPending = true
    bringTask.variables = 'c'
    board.mockReturnValue(
      boardData([], [{ task: task('c', 'Late one'), fromDate: '2026-01-10' }]),
    )
    renderBoard()

    expect(
      (
        screen.getByRole('button', {
          name: en.carryOver.bring,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })
})
