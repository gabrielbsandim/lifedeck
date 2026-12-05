import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import type * as DndKit from '@dnd-kit/core'
import type { DndContextProps } from '@dnd-kit/core'
import type { ReactNode } from 'react'
import { TaskDragList } from '@/components/task-drag-list'

let dnd: DndContextProps

vi.mock('@dnd-kit/core', async original => {
  const actual = await original<typeof DndKit>()
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      dnd = props
      return <actual.DndContext {...props} />
    },
    DragOverlay: ({ children }: { children: ReactNode }) => <>{children}</>,
  }
})

const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

function renderList(onReorder = vi.fn()) {
  render(
    <TaskDragList
      items={items}
      getId={item => item.id}
      onReorder={onReorder}
      className="rows"
      renderItem={(item, { overlay }) => (
        <li key={`${item.id}-${overlay}`}>
          {overlay ? `lifted ${item.id}` : `row ${item.id}`}
        </li>
      )}
    />,
  )
  return onReorder
}

function drag(activeId: string, overId: string | null) {
  act(() => {
    dnd.onDragStart?.({ active: { id: activeId } } as never)
  })
  act(() => {
    dnd.onDragEnd?.({
      active: { id: activeId },
      over: overId === null ? null : { id: overId },
    } as never)
  })
}

describe('TaskDragList', () => {
  let onReorder: ReturnType<typeof vi.fn>

  beforeEach(() => {
    onReorder = renderList() as ReturnType<typeof vi.fn>
  })

  it('renders every item', () => {
    expect(screen.getAllByText(/^row /)).toHaveLength(3)
  })

  it('shows the lifted copy while dragging and drops it afterwards', () => {
    act(() => {
      dnd.onDragStart?.({ active: { id: 'b' } } as never)
    })
    expect(screen.getByText('lifted b')).toBeTruthy()

    act(() => {
      dnd.onDragCancel?.({ active: { id: 'b' } } as never)
    })
    expect(screen.queryByText('lifted b')).toBeNull()
  })

  it('reports the new order when an item lands on another', () => {
    drag('a', 'c')

    expect(onReorder).toHaveBeenCalledWith(['b', 'c', 'a'])
    expect(screen.queryByText('lifted a')).toBeNull()
  })

  it('does nothing when dropped outside or on itself', () => {
    drag('a', null)
    drag('b', 'b')

    expect(onReorder).not.toHaveBeenCalled()
  })

  it('does nothing when an id is unknown', () => {
    drag('a', 'zzz')
    drag('zzz', 'a')

    expect(onReorder).not.toHaveBeenCalled()
  })
})
