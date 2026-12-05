import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { ListsManager } from '@/components/lists-manager'

const userLists = vi.fn()
const summary = vi.fn()
const board = vi.fn()
const session = vi.fn()
const members = vi.fn()
const createList = { mutate: vi.fn(), isPending: false }

vi.mock('@/lib/api/use-lists', () => ({
  useUserLists: () => userLists(),
  useListSummary: (id: string) => summary(id),
  useCreateList: () => createList,
}))
vi.mock('@/lib/api/use-daily-board', () => ({ useDailyBoard: () => board() }))
vi.mock('@/lib/api/use-share', () => ({ useMembers: () => members() }))
vi.mock('@/lib/api/use-session', () => ({ useSession: () => session() }))

const en = getMessages('en')

function list(id: string, title: string, visibility = 'private') {
  return { id, title, visibility }
}

function lists(items: object[], extra: object = {}) {
  return {
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
    data: { pages: [{ items }] },
    ...extra,
  }
}

function renderManager() {
  render(
    <MessagesProvider locale="en" messages={en}>
      <ListsManager />
    </MessagesProvider>,
  )
}

describe('ListsManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createList.isPending = false
    userLists.mockReturnValue(lists([]))
    summary.mockReturnValue({ isPending: false, data: [] })
    board.mockReturnValue({ isPending: false, data: undefined })
    session.mockReturnValue({ data: null })
    members.mockReturnValue({ data: undefined })
  })

  it('shows a skeleton while the lists load', () => {
    userLists.mockReturnValue({ isPending: true })
    renderManager()

    expect(screen.queryByRole('button', { name: en.lists.newList })).toBeNull()
  })

  it('offers a retry when the lists fail to load', () => {
    const refetch = vi.fn()
    userLists.mockReturnValue({ isPending: false, isError: true, refetch })
    renderManager()

    fireEvent.click(screen.getByRole('button', { name: en.common.retry }))

    expect(refetch).toHaveBeenCalled()
  })

  it('summarises today with people and progress', () => {
    session.mockReturnValue({
      data: { id: 'u1', displayName: 'Ana', avatarUrl: null },
    })
    members.mockReturnValue({
      data: [
        { userId: 'u1', displayName: 'Ana' },
        { userId: 'u2', displayName: 'Bruno' },
      ],
    })
    board.mockReturnValue({
      isPending: false,
      data: {
        list: { id: 'daily-1' },
        tasks: [{ status: 'completed' }, { status: 'pending' }],
      },
    })
    renderManager()

    expect(screen.getByText(en.nav.today)).toBeTruthy()
    expect(
      screen.getByText(
        en.task.progress.replace('{done}', '1').replace('{total}', '2'),
      ),
    ).toBeTruthy()
  })

  it('keeps today blank while its board loads', () => {
    board.mockReturnValue({ isPending: true, data: undefined })
    renderManager()

    expect(screen.getByText(en.list.daily)).toBeTruthy()
  })

  it('lists standalone lists with their badge and progress', () => {
    userLists.mockReturnValue(
      lists([list('l1', 'Groceries'), list('l2', 'Trip', 'link')]),
    )
    summary.mockImplementation((id: string) =>
      id === 'l1'
        ? { isPending: false, data: [{ status: 'completed' }] }
        : { isPending: true, data: undefined },
    )
    renderManager()

    expect(
      screen.getByRole('link', { name: /Groceries/ }).getAttribute('href'),
    ).toBe('/lists/l1')
    expect(screen.getByText('1/1 · 100%')).toBeTruthy()
    expect(screen.getByText(en.lists.you)).toBeTruthy()
    expect(screen.getByText(en.lists.sharedBadge)).toBeTruthy()
  })

  it('shows only a percentage for a list with no tasks', () => {
    userLists.mockReturnValue(lists([list('l1', 'Empty')]))
    renderManager()

    expect(screen.getByText('0%')).toBeTruthy()
  })

  it('loads more lists on demand', () => {
    const fetchNextPage = vi.fn()
    userLists.mockReturnValue(lists([], { hasNextPage: true, fetchNextPage }))
    renderManager()

    fireEvent.click(screen.getByRole('button', { name: en.common.loadMore }))

    expect(fetchNextPage).toHaveBeenCalled()
  })

  it('tolerates a lists response without data', () => {
    userLists.mockReturnValue(lists([], { data: undefined }))
    renderManager()

    expect(screen.getByRole('button', { name: en.lists.newList })).toBeTruthy()
  })

  it('creates a trimmed list and closes the form', () => {
    createList.mutate.mockImplementation((_input, options) =>
      options.onSuccess(),
    )
    renderManager()

    fireEvent.click(screen.getByRole('button', { name: en.lists.newList }))
    const field = screen.getByLabelText(en.lists.namePlaceholder)
    fireEvent.change(field, { target: { value: '  ' } })
    fireEvent.submit(field.closest('form')!)
    expect(createList.mutate).not.toHaveBeenCalled()

    fireEvent.change(field, { target: { value: ' Books ' } })
    fireEvent.click(screen.getByRole('button', { name: en.lists.create }))

    expect(createList.mutate).toHaveBeenCalledWith(
      { title: 'Books', type: 'standalone' },
      expect.any(Object),
    )
    expect(screen.getByRole('button', { name: en.lists.newList })).toBeTruthy()
  })

  it('cancels list creation', () => {
    renderManager()

    fireEvent.click(screen.getByRole('button', { name: en.lists.newList }))
    fireEvent.click(screen.getByRole('button', { name: en.recurring.cancel }))

    expect(screen.getByRole('button', { name: en.lists.newList })).toBeTruthy()
  })
})
