import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { MemberView, TaskView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { TaskSheet, type TaskSheetProps } from '@/components/task-sheet'

const subtasks = vi.fn()
const createSubtask = { mutate: vi.fn() }
const updateSubtask = { mutate: vi.fn() }
const deleteSubtask = { mutate: vi.fn() }

vi.mock('@/lib/api/use-subtasks', () => ({
  useSubtasks: () => subtasks(),
  useCreateSubtask: () => createSubtask,
  useUpdateSubtask: () => updateSubtask,
  useDeleteSubtask: () => deleteSubtask,
}))

const en = getMessages('en')

const TASK: TaskView = {
  id: 'task-1',
  listId: 'list-1',
  title: 'Buy milk',
  status: 'pending',
  observation: null,
  assigneeId: null,
  recurringTaskId: null,
  isPrivate: false,
  position: 0,
  carriedFromDate: null,
  carriedForward: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  completedAt: null,
  subtasks: { total: 0, completed: 0 },
}

function member(userId: string, displayName: string): MemberView {
  return {
    id: `m-${userId}`,
    listId: 'list-1',
    userId,
    displayName,
    role: 'editor',
    addedAt: '2026-01-01T00:00:00.000Z',
  }
}

function sheetProps(overrides: Partial<TaskSheetProps> = {}): TaskSheetProps {
  return {
    task: TASK,
    members: [],
    self: null,
    boardKey: ['board'],
    open: true,
    onClose: vi.fn(),
    onToggle: vi.fn(),
    onUpdate: vi.fn(),
    onDelete: vi.fn(),
    ...overrides,
  }
}

function ui(props: TaskSheetProps) {
  return (
    <MessagesProvider locale="en" messages={en}>
      <TaskSheet {...props} />
    </MessagesProvider>
  )
}

function renderSheet(overrides: Partial<TaskSheetProps> = {}) {
  const props = sheetProps(overrides)
  const view = render(ui(props))
  return { props, ...view }
}

const titleField = () =>
  screen.getByRole('textbox', { name: en.task.editTitle }) as HTMLInputElement
const noteField = () =>
  screen.getByRole('textbox', { name: en.task.note }) as HTMLInputElement

describe('TaskSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    subtasks.mockReturnValue({ data: [] })
  })

  it('renders nothing while closed', () => {
    renderSheet({ open: false })

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes from the scrim and from Escape', () => {
    const { props } = renderSheet()

    fireEvent.click(screen.getByRole('button', { name: en.share.close }))
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(props.onClose).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(props.onClose).toHaveBeenCalledTimes(2)
  })

  it('toggles completion from the checkbox', () => {
    const { props } = renderSheet()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Buy milk' }))

    expect(props.onToggle).toHaveBeenCalledWith(TASK)
  })

  it('saves a renamed title on blur, trimmed', () => {
    const { props } = renderSheet()

    fireEvent.change(titleField(), { target: { value: '  Buy oat milk ' } })
    fireEvent.blur(titleField())

    expect(props.onUpdate).toHaveBeenCalledWith('task-1', {
      title: 'Buy oat milk',
    })
  })

  it('restores the title when it is blank or unchanged', () => {
    const { props } = renderSheet()

    fireEvent.change(titleField(), { target: { value: '   ' } })
    fireEvent.blur(titleField())
    expect(titleField().value).toBe('Buy milk')

    fireEvent.blur(titleField())
    expect(props.onUpdate).not.toHaveBeenCalled()
  })

  it('commits the title with Enter and focuses it from the pencil', () => {
    const { props } = renderSheet()

    fireEvent.click(screen.getByRole('button', { name: en.task.editTitle }))
    expect(document.activeElement).toBe(titleField())

    fireEvent.change(titleField(), { target: { value: 'Renamed' } })
    fireEvent.keyDown(titleField(), { key: 'a' })
    fireEvent.keyDown(titleField(), { key: 'Enter' })

    expect(props.onUpdate).toHaveBeenCalledWith('task-1', { title: 'Renamed' })
  })

  it('saves, clears and skips the note on blur', () => {
    const { props, rerender } = renderSheet()

    fireEvent.blur(noteField())
    expect(props.onUpdate).not.toHaveBeenCalled()

    noteField().focus()
    fireEvent.change(noteField(), { target: { value: ' call first ' } })
    fireEvent.keyDown(noteField(), { key: 'a' })
    fireEvent.keyDown(noteField(), { key: 'Enter' })
    expect(props.onUpdate).toHaveBeenCalledWith('task-1', {
      observation: 'call first',
    })

    const noted = { ...TASK, observation: 'call first' }
    rerender(ui({ ...props, task: noted }))
    fireEvent.change(noteField(), { target: { value: '' } })
    fireEvent.blur(noteField())
    expect(props.onUpdate).toHaveBeenLastCalledWith('task-1', {
      observation: null,
    })
  })

  it('loads the drafts of a different task into the sheet', () => {
    const { props, rerender } = renderSheet()

    rerender(
      ui({
        ...props,
        task: { ...TASK, id: 'task-2', title: 'Walk dog', observation: 'park' },
      }),
    )

    expect(titleField().value).toBe('Walk dog')
    expect(noteField().value).toBe('park')
  })

  it('marks a completed recurring task', () => {
    renderSheet({
      task: { ...TASK, status: 'completed', recurringTaskId: 'rec-1' },
    })

    expect(screen.getByText(en.task.recurring)).toBeTruthy()
    expect(titleField().className).toContain('line-through')
  })

  it('toggles privacy', () => {
    const { props } = renderSheet({ task: { ...TASK, isPrivate: true } })

    const toggle = screen.getByRole('switch', { name: en.task.togglePrivacy })
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(toggle)

    expect(props.onUpdate).toHaveBeenCalledWith('task-1', { isPrivate: false })
  })

  it('assigns and unassigns among self and members without duplicating self', () => {
    const { props, rerender } = renderSheet({
      self: { id: 'u1', name: 'Ana Souza' },
      members: [member('u1', 'Ana Souza'), member('u2', 'Bruno Lima')],
    })

    expect(screen.getAllByRole('button', { name: 'Ana' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Bruno' }))
    expect(props.onUpdate).toHaveBeenCalledWith('task-1', {
      assigneeId: 'u2',
    })

    rerender(ui({ ...props, task: { ...TASK, assigneeId: 'u2' } }))
    fireEvent.click(screen.getByRole('button', { name: 'Bruno' }))
    expect(props.onUpdate).toHaveBeenLastCalledWith('task-1', {
      assigneeId: null,
    })
  })

  it('hides the assignee row when nobody can be assigned', () => {
    renderSheet()

    expect(screen.queryByText(en.task.assignee)).toBeNull()
  })

  it('deletes the task and closes', () => {
    const { props } = renderSheet()

    fireEvent.click(screen.getByRole('button', { name: en.task.delete }))

    expect(props.onDelete).toHaveBeenCalledWith(TASK)
    expect(props.onClose).toHaveBeenCalled()
  })

  it('omits the delete button without a handler', () => {
    renderSheet({ onDelete: undefined })

    expect(screen.queryByRole('button', { name: en.task.delete })).toBeNull()
  })

  describe('subtasks', () => {
    const items = [
      { id: 's1', title: 'Open fridge', status: 'pending' },
      { id: 's2', title: 'Pour', status: 'completed' },
    ]

    it('lists them with progress and updates or deletes them', () => {
      subtasks.mockReturnValue({ data: items })
      renderSheet({ task: { ...TASK, subtasks: { total: 2, completed: 1 } } })

      expect(
        screen.getByText(
          en.subtask.progress.replace('{done}', '1').replace('{total}', '2'),
        ),
      ).toBeTruthy()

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

      fireEvent.click(
        screen.getAllByRole('button', { name: en.subtask.delete })[0]!,
      )
      expect(deleteSubtask.mutate).toHaveBeenCalledWith('s1')
    })

    it('adds a trimmed subtask and ignores a blank one', () => {
      renderSheet()
      const field = screen.getByLabelText(en.subtask.add) as HTMLInputElement

      fireEvent.change(field, { target: { value: '   ' } })
      fireEvent.submit(field.closest('form')!)
      expect(createSubtask.mutate).not.toHaveBeenCalled()

      fireEvent.change(field, { target: { value: ' Wash glass ' } })
      fireEvent.submit(field.closest('form')!)
      expect(createSubtask.mutate).toHaveBeenCalledWith({ title: 'Wash glass' })
      expect(field.value).toBe('')
    })

    it('tolerates a subtask list that has not loaded', () => {
      subtasks.mockReturnValue({ data: undefined })
      renderSheet()

      expect(screen.getByLabelText(en.subtask.add)).toBeTruthy()
    })
  })
})
