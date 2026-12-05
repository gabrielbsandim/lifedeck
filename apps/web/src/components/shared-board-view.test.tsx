import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { SharedBoardView } from '@/components/shared-board-view'

const push = vi.fn()
const useSharedBoard = vi.fn()
const useSession = vi.fn()
const join = { mutate: vi.fn(), isPending: false }

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('@/lib/api/use-shared-board', () => ({
  useSharedBoard: () => useSharedBoard(),
  useJoinSharedList: () => join,
}))
vi.mock('@/components/onboarding-card', () => ({
  OnboardingCard: () => <p>onboarding card</p>,
}))

const en = getMessages('en')

function board(role: 'editor' | 'viewer', tasks: object[] = []) {
  return {
    isPending: false,
    isError: false,
    data: { list: { id: 'list-1', title: 'Groceries' }, role, tasks },
  }
}

function renderView() {
  render(
    <MessagesProvider locale="en" messages={en}>
      <SharedBoardView token="tok" />
    </MessagesProvider>,
  )
}

describe('SharedBoardView', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    join.isPending = false
    useSession.mockReturnValue({ isPending: false, data: null })
  })

  it('shows a skeleton while loading', () => {
    useSharedBoard.mockReturnValue({ isPending: true })
    renderView()

    expect(screen.queryByRole('heading')).toBeNull()
  })

  it('shows the error state with a link home', () => {
    useSharedBoard.mockReturnValue({ isPending: false, isError: true })
    renderView()

    expect(screen.getByText(en.common.error)).toBeTruthy()
    expect(
      screen.getByRole('link', { name: en.app.name }).getAttribute('href'),
    ).toBe('/')
  })

  it('renders an empty read-only list', () => {
    useSharedBoard.mockReturnValue(board('viewer'))
    renderView()

    expect(screen.getByRole('heading', { name: 'Groceries' })).toBeTruthy()
    expect(screen.getByText(en.share.readOnly)).toBeTruthy()
    expect(screen.getByText(en.task.empty)).toBeTruthy()
    expect(screen.queryByText(en.share.join)).toBeNull()
  })

  it('lists tasks with progress and offers onboarding to anonymous editors', () => {
    useSharedBoard.mockReturnValue(
      board('editor', [
        { id: 't1', title: 'Milk', status: 'completed' },
        { id: 't2', title: 'Eggs', status: 'pending' },
      ]),
    )
    renderView()

    expect(screen.getByText(en.share.editable)).toBeTruthy()
    expect(
      screen.getByText(
        en.task.progress.replace('{done}', '1').replace('{total}', '2'),
      ),
    ).toBeTruthy()
    expect(screen.getByText('Milk').className).toContain('line-through')
    expect(screen.getByText('Eggs').className).not.toContain('line-through')
    expect(screen.getByText('onboarding card')).toBeTruthy()
  })

  it('lets a signed-in editor join and go to the list', () => {
    useSession.mockReturnValue({ isPending: false, data: { id: 'u1' } })
    useSharedBoard.mockReturnValue(board('editor'))
    join.mutate.mockImplementation((_input, options) => options.onSuccess())
    renderView()

    fireEvent.click(screen.getByRole('button', { name: en.share.join }))

    expect(push).toHaveBeenCalledWith('/lists/list-1')
  })
})
