import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DndContext } from '@dnd-kit/core'
import { SortableContext } from '@dnd-kit/sortable'
import { getMessages } from '@lifedeck/i18n'
import type { TaskView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { DailyTaskRow, DailyTaskRowOverlay } from '@/components/daily-task-row'

vi.mock('@/components/task-sheet', () => ({
  TaskSheet: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? (
      <button type="button" onClick={onClose}>
        sheet open
      </button>
    ) : null,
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

function props(task: Partial<TaskView> = {}) {
  return {
    task: { ...TASK, ...task },
    members: [],
    self: null,
    boardKey: ['board'],
    onToggle: vi.fn(),
    onUpdate: vi.fn(),
    onDelete: vi.fn(),
  }
}

function renderRow(task: Partial<TaskView> = {}) {
  const rowProps = props(task)
  render(
    <MessagesProvider locale="en" messages={en}>
      <DndContext>
        <SortableContext items={[TASK.id]}>
          <ul>
            <DailyTaskRow {...rowProps} />
          </ul>
        </SortableContext>
      </DndContext>
    </MessagesProvider>,
  )
  return rowProps
}

describe('DailyTaskRow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('toggles the task from its checkbox', () => {
    const rowProps = renderRow()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Buy milk' }))

    expect(rowProps.onToggle).toHaveBeenCalledWith(rowProps.task)
  })

  it('opens and closes the detail sheet from both edit buttons', () => {
    renderRow()
    const [titleButton, chevron] = screen.getAllByRole('button', {
      name: en.task.edit,
    })

    fireEvent.click(titleButton!)
    fireEvent.click(screen.getByText('sheet open'))
    expect(screen.queryByText('sheet open')).toBeNull()

    fireEvent.click(chevron!)
    expect(screen.getByText('sheet open')).toBeTruthy()
  })

  it('shows the observation, subtask progress, privacy and recurrence', () => {
    renderRow({
      observation: 'Skimmed',
      subtasks: { total: 4, completed: 1 },
      isPrivate: true,
      recurringTaskId: 'rec-1',
    })

    expect(screen.getByText('Skimmed')).toBeTruthy()
    expect(
      screen.getByText(
        en.subtask.progress.replace('{done}', '1').replace('{total}', '4'),
      ),
    ).toBeTruthy()
    expect(screen.getByTitle(en.task.private)).toBeTruthy()
    expect(screen.getByTitle(en.task.recurring)).toBeTruthy()
  })

  it('strikes through a completed title', () => {
    renderRow({ status: 'completed' })

    expect(screen.getByText('Buy milk').className).toContain('line-through')
  })
})

describe('DailyTaskRowOverlay', () => {
  it('renders the lifted copy without a detail sheet', () => {
    render(
      <MessagesProvider locale="en" messages={en}>
        <ul>
          <DailyTaskRowOverlay {...props()} />
        </ul>
      </MessagesProvider>,
    )

    fireEvent.click(screen.getAllByRole('button', { name: en.task.edit })[0]!)

    expect(screen.getByText('Buy milk')).toBeTruthy()
    expect(screen.queryByText('sheet open')).toBeNull()
  })
})
