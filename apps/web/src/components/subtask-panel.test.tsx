import { Fragment } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { DndContext } from '@dnd-kit/core'
import { SortableContext } from '@dnd-kit/sortable'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { SubtaskDialog, SubtaskInline } from '@/components/subtask-panel'

const subtasks = vi.fn()
const createSubtask = { mutate: vi.fn() }
const updateSubtask = { mutate: vi.fn() }
const deleteSubtask = { mutate: vi.fn() }
const reorderSubtasks = { mutate: vi.fn() }
let onReorder: ((ids: string[]) => void) | undefined

vi.mock('@/lib/api/use-subtasks', () => ({
  useSubtasks: () => subtasks(),
  useCreateSubtask: () => createSubtask,
  useUpdateSubtask: () => updateSubtask,
  useDeleteSubtask: () => deleteSubtask,
  useReorderSubtasks: () => reorderSubtasks,
}))
vi.mock('@/components/task-drag-list', () => ({
  TaskDragList: (props: {
    items: { id: string }[]
    className?: string
    onReorder: (ids: string[]) => void
    renderItem: (
      item: { id: string },
      opts: { overlay: boolean },
    ) => React.ReactNode
  }) => {
    onReorder = props.onReorder
    return (
      <DndContext>
        <SortableContext items={props.items.map(item => item.id)}>
          <ul>
            {props.items.map(item => (
              <Fragment key={item.id}>
                {props.renderItem(item, { overlay: false })}
              </Fragment>
            ))}
          </ul>
          <ul data-testid="overlay">
            {props.items.slice(0, 1).map(item => (
              <Fragment key={item.id}>
                {props.renderItem(item, { overlay: true })}
              </Fragment>
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    )
  },
}))

const en = getMessages('en')
const t = en.subtask

const ITEMS = [
  { id: 's1', title: 'Open fridge', status: 'pending' },
  { id: 's2', title: 'Pour', status: 'completed' },
]

function wrap(node: React.ReactNode) {
  return (
    <MessagesProvider locale="en" messages={en}>
      {node}
    </MessagesProvider>
  )
}

describe('SubtaskInline', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    subtasks.mockReturnValue({ data: ITEMS })
  })

  it('toggles subtasks and opens the manager', () => {
    const onManage = vi.fn()
    render(
      wrap(
        <SubtaskInline taskId="t1" boardKey={['board']} onManage={onManage} />,
      ),
    )

    fireEvent.click(screen.getByRole('checkbox', { name: 'Open fridge' }))
    expect(updateSubtask.mutate).toHaveBeenCalledWith({
      id: 's1',
      input: { status: 'completed' },
    })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pour' }))
    expect(updateSubtask.mutate).toHaveBeenLastCalledWith({
      id: 's2',
      input: { status: 'pending' },
    })

    fireEvent.click(screen.getByRole('button', { name: t.manage }))
    expect(onManage).toHaveBeenCalled()
  })

  it('adds a trimmed subtask and ignores a blank one', () => {
    subtasks.mockReturnValue({ data: undefined })
    render(
      wrap(
        <SubtaskInline taskId="t1" boardKey={['board']} onManage={vi.fn()} />,
      ),
    )
    const field = screen.getByLabelText(t.add) as HTMLInputElement

    fireEvent.change(field, { target: { value: ' ' } })
    fireEvent.submit(field.closest('form')!)
    expect(createSubtask.mutate).not.toHaveBeenCalled()

    fireEvent.change(field, { target: { value: ' Rinse ' } })
    fireEvent.submit(field.closest('form')!)
    expect(createSubtask.mutate).toHaveBeenCalledWith({ title: 'Rinse' })
    expect(field.value).toBe('')
  })
})

describe('SubtaskDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    subtasks.mockReturnValue({ data: ITEMS })
  })

  function renderDialog(onClose = vi.fn()) {
    render(
      wrap(
        <SubtaskDialog
          taskId="t1"
          taskTitle="Pour milk"
          boardKey={['board']}
          open
          onClose={onClose}
        />,
      ),
    )
    return onClose
  }

  it('shows an empty state without subtasks', () => {
    subtasks.mockReturnValue({ data: undefined })
    renderDialog()

    expect(screen.getByText(t.empty)).toBeTruthy()
  })

  it('toggles and deletes subtasks and forwards a reorder', () => {
    renderDialog()
    const list = screen.getAllByRole('list')[0]!

    fireEvent.click(within(list).getByRole('checkbox', { name: 'Open fridge' }))
    expect(updateSubtask.mutate).toHaveBeenCalledWith({
      id: 's1',
      input: { status: 'completed' },
    })
    fireEvent.click(within(list).getByRole('checkbox', { name: 'Pour' }))
    expect(updateSubtask.mutate).toHaveBeenLastCalledWith({
      id: 's2',
      input: { status: 'pending' },
    })

    fireEvent.click(within(list).getAllByRole('button', { name: t.delete })[1]!)
    expect(deleteSubtask.mutate).toHaveBeenCalledWith('s2')

    onReorder?.(['s2', 's1'])
    expect(reorderSubtasks.mutate).toHaveBeenCalledWith(['s2', 's1'])
    expect(
      within(list).getAllByRole('button', { name: t.reorder }),
    ).toHaveLength(2)
  })

  it('renders the lifted copy with a decorative grip', () => {
    renderDialog()
    const overlay = screen.getByTestId('overlay')

    expect(within(overlay).getByText('Open fridge')).toBeTruthy()
    expect(
      within(overlay).queryByRole('button', { name: t.reorder }),
    ).toBeNull()
  })

  it('renames a subtask on blur and Enter, and cancels with Escape', () => {
    renderDialog()
    const list = screen.getAllByRole('list')[0]!

    fireEvent.click(within(list).getAllByRole('button', { name: t.rename })[0]!)
    let field = within(list).getByRole('textbox', { name: t.rename })
    fireEvent.change(field, { target: { value: ' Open freezer ' } })
    fireEvent.blur(field)
    expect(updateSubtask.mutate).toHaveBeenCalledWith({
      id: 's1',
      input: { title: 'Open freezer' },
    })

    fireEvent.click(within(list).getAllByRole('button', { name: t.rename })[0]!)
    field = within(list).getByRole('textbox', { name: t.rename })
    fireEvent.change(field, { target: { value: 'Open door' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(updateSubtask.mutate).toHaveBeenLastCalledWith({
      id: 's1',
      input: { title: 'Open door' },
    })

    fireEvent.click(within(list).getAllByRole('button', { name: t.rename })[0]!)
    field = within(list).getByRole('textbox', { name: t.rename })
    fireEvent.change(field, { target: { value: 'Discarded' } })
    fireEvent.keyDown(field, { key: 'a' })
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(within(list).queryByRole('textbox', { name: t.rename })).toBeNull()
    expect(updateSubtask.mutate).toHaveBeenCalledTimes(2)
  })

  it('does not save a blank or unchanged rename', () => {
    renderDialog()
    const list = screen.getAllByRole('list')[0]!

    fireEvent.click(within(list).getAllByRole('button', { name: t.rename })[0]!)
    const field = within(list).getByRole('textbox', { name: t.rename })
    fireEvent.change(field, { target: { value: '  ' } })
    fireEvent.blur(field)

    expect(updateSubtask.mutate).not.toHaveBeenCalled()
  })

  it('adds a subtask from the form', () => {
    renderDialog()
    const field = screen.getByLabelText(t.add)

    fireEvent.change(field, { target: { value: 'Dry' } })
    fireEvent.submit(field.closest('form')!)

    expect(createSubtask.mutate).toHaveBeenCalledWith({ title: 'Dry' })
  })
})
