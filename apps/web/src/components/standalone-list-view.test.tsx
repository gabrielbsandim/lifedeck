import { Fragment } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { StandaloneListView } from '@/components/standalone-list-view'

const push = vi.fn()
const list = vi.fn()
const tasks = vi.fn()
const session = vi.fn()
const members = vi.fn()
const mutation = () => ({ mutate: vi.fn(), isPending: false })
const createTask = mutation()
const updateTask = mutation()
const deleteTask = mutation()
const reorderTasks = mutation()
const renameList = mutation()
const deleteList = mutation()
const leaveList = mutation()
let rowProps: Record<string, (...args: never[]) => void>
let onReorder: (ids: string[]) => void

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/lib/api/use-session', () => ({ useSession: () => session() }))
vi.mock('@/lib/api/use-share', () => ({ useMembers: () => members() }))
vi.mock('@/lib/api/use-lists', () => ({
  listTasksKey: (id: string) => ['list-tasks', id],
  useList: () => list(),
  useListTasks: () => tasks(),
  useCreateListTask: () => createTask,
  useUpdateListTask: () => updateTask,
  useDeleteListTask: () => deleteTask,
  useReorderListTasks: () => reorderTasks,
  useRenameList: () => renameList,
  useDeleteList: () => deleteList,
  useLeaveList: () => leaveList,
}))
vi.mock('@/components/share-dialog', () => ({
  ShareDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? (
      <button type="button" onClick={onClose}>
        share dialog
      </button>
    ) : null,
}))
vi.mock('@/components/task-drag-list', () => ({
  TaskDragList: (props: {
    items: { id: string }[]
    onReorder: (ids: string[]) => void
    renderItem: (
      item: { id: string },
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

function renderView() {
  render(
    <MessagesProvider locale="en" messages={en}>
      <StandaloneListView listId="list-1" />
    </MessagesProvider>,
  )
}

function asOwner() {
  session.mockReturnValue({ data: { id: 'u1', displayName: 'Ana' } })
}

describe('StandaloneListView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const hook of [
      createTask,
      updateTask,
      deleteTask,
      reorderTasks,
      renameList,
      deleteList,
      leaveList,
    ]) {
      hook.isPending = false
    }
    list.mockReturnValue({
      isPending: false,
      isError: false,
      data: { id: 'list-1', ownerId: 'u1', title: 'Groceries' },
    })
    tasks.mockReturnValue({ isPending: false, isError: false, data: [] })
    members.mockReturnValue({ data: [] })
    asOwner()
  })

  it('shows a skeleton while loading', () => {
    list.mockReturnValue({ isPending: true })
    renderView()

    expect(screen.queryByRole('link')).toBeNull()
  })

  it('shows the error state with a way back', () => {
    tasks.mockReturnValue({ isPending: false, isError: true })
    renderView()

    expect(screen.getByText(en.common.error)).toBeTruthy()
    expect(
      screen.getByRole('link', { name: en.lists.back }).getAttribute('href'),
    ).toBe('/lists')
  })

  it('shows the empty state and progress for an empty list', () => {
    renderView()

    expect(screen.getByText(en.task.empty)).toBeTruthy()
    expect(screen.getByText('0%')).toBeTruthy()
  })

  it('sorts completed tasks last and wires the row actions', () => {
    const open = task('b', 'Open one')
    const done = task('a', 'Done one', 'completed')
    tasks.mockReturnValue({
      isPending: false,
      isError: false,
      data: [done, open],
    })
    members.mockReturnValue({ data: [{ userId: 'u2' }] })
    renderView()

    expect(screen.getAllByText(/^row:/).map(node => node.textContent)).toEqual([
      'row:Open one',
      'row:Done one',
    ])
    expect(screen.getByText('overlay:Open one')).toBeTruthy()
    expect(screen.getByText('50%')).toBeTruthy()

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

  it('shows the members row data as undefined for anonymous sessions', () => {
    session.mockReturnValue({ data: null })
    tasks.mockReturnValue({
      isPending: false,
      isError: false,
      data: [task('a', 'One')],
    })
    members.mockReturnValue({ data: undefined })
    renderView()

    expect(screen.getByText('row:One')).toBeTruthy()
  })

  it('celebrates a finished list', () => {
    tasks.mockReturnValue({
      isPending: false,
      isError: false,
      data: [task('a', 'Only', 'completed')],
    })
    renderView()

    expect(screen.getByText('100%')).toBeTruthy()
  })

  it('adds a trimmed task, clears the field and ignores blanks', () => {
    createTask.mutate.mockImplementation((_input, options) =>
      options.onSuccess(),
    )
    renderView()
    const field = screen.getByLabelText(en.task.add) as HTMLInputElement

    fireEvent.change(field, { target: { value: ' ' } })
    fireEvent.submit(field.closest('form')!)
    expect(createTask.mutate).not.toHaveBeenCalled()

    fireEvent.change(field, { target: { value: ' Milk ' } })
    fireEvent.submit(field.closest('form')!)
    expect(createTask.mutate).toHaveBeenCalledWith(
      { listId: 'list-1', title: 'Milk' },
      expect.any(Object),
    )
    expect(field.value).toBe('')
  })

  it('lets the owner rename the list', () => {
    renameList.mutate.mockImplementation((_input, options) =>
      options.onSuccess(),
    )
    renderView()

    fireEvent.click(screen.getByTitle(en.recurring.edit))
    const field = screen.getByLabelText(
      en.lists.namePlaceholder,
    ) as HTMLInputElement
    expect(field.value).toBe('Groceries')

    fireEvent.change(field, { target: { value: '  ' } })
    fireEvent.submit(field.closest('form')!)
    expect(renameList.mutate).not.toHaveBeenCalled()

    fireEvent.change(field, { target: { value: ' Pantry ' } })
    fireEvent.submit(field.closest('form')!)
    expect(renameList.mutate).toHaveBeenCalledWith(
      { title: 'Pantry' },
      expect.any(Object),
    )
    expect(screen.getByTitle(en.recurring.edit)).toBeTruthy()
  })

  it('opens the share dialog for the owner', () => {
    renderView()

    fireEvent.click(screen.getByRole('button', { name: en.list.share }))
    fireEvent.click(screen.getByText('share dialog'))

    expect(screen.queryByText('share dialog')).toBeNull()
  })

  it('confirms before deleting the list and then returns to the lists', () => {
    deleteList.mutate.mockImplementation((_id, options) => options.onSuccess())
    renderView()

    fireEvent.click(screen.getByRole('button', { name: en.recurring.delete }))
    expect(screen.getByText(en.lists.deleteBody)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.recurring.cancel }))
    expect(screen.queryByText(en.lists.deleteBody)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en.recurring.delete }))
    const confirm = screen
      .getAllByRole('button', { name: en.recurring.delete })
      .at(-1)!
    fireEvent.click(confirm)

    expect(deleteList.mutate).toHaveBeenCalledWith('list-1', expect.any(Object))
    expect(push).toHaveBeenCalledWith('/lists')
  })

  describe('as a member', () => {
    beforeEach(() => {
      session.mockReturnValue({ data: { id: 'u9', displayName: 'Bruno' } })
    })

    it('shows the shared badge without owner controls', () => {
      renderView()

      expect(screen.getByRole('heading', { name: 'Groceries' })).toBeTruthy()
      expect(screen.getByText(en.list.shared)).toBeTruthy()
      expect(screen.queryByRole('button', { name: en.list.share })).toBeNull()
    })

    it('confirms before leaving and then returns to the lists', () => {
      leaveList.mutate.mockImplementation((_id, options) => options.onSuccess())
      renderView()

      fireEvent.click(screen.getByRole('button', { name: en.lists.leave }))
      expect(screen.getByText(en.lists.leaveBody)).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: en.recurring.cancel }))
      expect(screen.queryByText(en.lists.leaveBody)).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: en.lists.leave }))
      fireEvent.click(
        screen.getAllByRole('button', { name: en.lists.leave }).at(-1)!,
      )

      expect(leaveList.mutate).toHaveBeenCalledWith(
        'list-1',
        expect.any(Object),
      )
      expect(push).toHaveBeenCalledWith('/lists')
    })
  })
})
