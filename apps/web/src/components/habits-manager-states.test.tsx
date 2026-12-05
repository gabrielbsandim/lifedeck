import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { HabitView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { HabitsManager } from '@/components/habits-manager'

const useSession = vi.fn()
const useHabits = vi.fn()
const createMutate = vi.fn()
const updateMutate = vi.fn()
const deleteMutate = vi.fn()
const logMutate = vi.fn()

vi.mock('@/lib/api/use-session', () => ({ useSession: () => useSession() }))
vi.mock('@/lib/api/use-habits', () => ({
  useHabits: () => useHabits(),
  useCreateHabit: () => ({ mutate: createMutate, isPending: false }),
  useUpdateHabit: () => ({ mutate: updateMutate, isPending: false }),
  useDeleteHabit: () => ({ mutate: deleteMutate }),
  useLogHabit: () => ({ mutate: logMutate }),
}))
vi.mock('@/components/habit-form', () => ({
  HabitForm: (props: {
    initial?: { title: string }
    onSubmit: (input: unknown) => void
    onCancel: () => void
  }) => (
    <div data-testid="habit-form">
      <span>{props.initial?.title ?? 'new habit form'}</span>
      <button type="button" onClick={() => props.onSubmit({ title: 'X' })}>
        submit form
      </button>
      <button type="button" onClick={props.onCancel}>
        cancel form
      </button>
    </div>
  ),
}))

const en = getMessages('en')
const t = en.habits

function habit(overrides: Partial<HabitView> = {}): HabitView {
  return {
    id: 'h1',
    ownerId: 'u1',
    title: 'Meditate',
    cadence: { kind: 'daily' },
    checkinHour: null,
    active: true,
    createdAt: '2026-07-01T10:00:00.000Z',
    currentStreak: 0,
    doneToday: false,
    scheduledToday: true,
    recentDays: [
      { date: '2026-07-18', done: true, scheduled: true },
      { date: '2026-07-19', done: false, scheduled: true },
      { date: '2026-07-20', done: false, scheduled: false },
    ],
    ...overrides,
  }
}

function list(habits: HabitView[]) {
  useHabits.mockReturnValue({
    data: habits,
    isPending: false,
    isError: false,
    isSuccess: true,
  })
}

function renderManager() {
  return render(
    <MessagesProvider locale="en" messages={en}>
      <HabitsManager />
    </MessagesProvider>,
  )
}

function openMenu() {
  fireEvent.click(screen.getByLabelText(t.edit))
  return screen.getByRole('menu')
}

beforeEach(() => {
  vi.clearAllMocks()
  useSession.mockReturnValue({ data: { plan: 'pro' } })
})

describe('HabitsManager states', () => {
  it('shows skeletons while loading', () => {
    useHabits.mockReturnValue({
      data: undefined,
      isPending: true,
      isError: false,
      isSuccess: false,
    })
    const { container } = renderManager()
    expect(container.querySelectorAll('.h-44')).toHaveLength(2)
  })

  it('shows the error with a retry that refetches', () => {
    const refetch = vi.fn()
    useHabits.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      isSuccess: false,
      refetch,
    })
    renderManager()
    expect(screen.getByText(en.common.error)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: en.common.retry }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('shows the empty state and opens the form from its call to action', () => {
    list([])
    renderManager()
    expect(screen.getByText(t.emptyTitle)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t.emptyCta }))
    expect(screen.getByText('new habit form')).toBeInTheDocument()
    expect(screen.queryByText(t.emptyTitle)).toBeNull()
  })

  it('creates a habit and closes the form on success, or cancels', () => {
    list([habit()])
    renderManager()
    fireEvent.click(screen.getByRole('button', { name: t.add }))
    fireEvent.click(screen.getByText('submit form'))
    expect(createMutate).toHaveBeenCalledWith(
      { title: 'X' },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
    act(() => createMutate.mock.calls[0]?.[1].onSuccess())
    fireEvent.click(screen.getByRole('button', { name: t.add }))
    fireEvent.click(screen.getByText('cancel form'))
    expect(screen.getByRole('button', { name: t.add })).toBeInTheDocument()
  })

  it('turns the add button into an upsell on the free plan at the cap', () => {
    useSession.mockReturnValue({ data: { plan: 'free' } })
    list([habit()])
    renderManager()
    expect(screen.getByText(t.upsellTitle)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t.upsellCta })).toHaveAttribute(
      'href',
      '/settings/billing',
    )
    expect(screen.queryByRole('button', { name: t.add })).toBeNull()
  })

  it('keeps the add button on the free plan with no habits', () => {
    useSession.mockReturnValue({ data: { plan: 'free' } })
    list([])
    renderManager()
    expect(screen.getByRole('button', { name: t.add })).toBeInTheDocument()
  })
})

describe('HabitsManager cards', () => {
  it('describes daily, weekday and times-per-week cadences', () => {
    list([
      habit({ id: 'a', cadence: { kind: 'daily' } }),
      habit({ id: 'b', cadence: { kind: 'weekdays', weekdays: [1, 3] } }),
      habit({ id: 'c', cadence: { kind: 'times_per_week', count: 4 } }),
    ])
    renderManager()
    expect(screen.getByText(t.daily)).toBeInTheDocument()
    expect(screen.getByText('Mon, Wed')).toBeInTheDocument()
    expect(screen.getByText(`4 ${t.timesPerWeekUnit}`)).toBeInTheDocument()
  })

  it('shows the streak only when positive', () => {
    list([habit({ currentStreak: 6 })])
    renderManager()
    expect(screen.getByTitle(t.streakAria)).toHaveTextContent('6')
  })

  it('hides the streak when it is zero', () => {
    list([habit({ currentStreak: 0 })])
    renderManager()
    expect(screen.queryByTitle(t.streakAria)).toBeNull()
  })

  it('toggles today from the main button in both directions', () => {
    list([habit({ doneToday: false })])
    const { unmount } = renderManager()
    const button = screen.getByRole('button', { name: t.markDone })
    expect(button).toHaveTextContent(t.checkDo)
    fireEvent.click(button)
    expect(logMutate).toHaveBeenLastCalledWith({
      id: 'h1',
      input: { done: true },
    })
    unmount()

    list([habit({ doneToday: true })])
    renderManager()
    const done = screen.getByRole('button', { name: t.markDone })
    expect(done).toHaveTextContent(t.checkDone)
    fireEvent.click(done)
    expect(logMutate).toHaveBeenLastCalledWith({
      id: 'h1',
      input: { done: false },
    })
  })

  it('un-checks a done day in the week bar', () => {
    list([habit()])
    renderManager()
    fireEvent.click(screen.getByLabelText(`${t.toggleDay} 2026-07-18`))
    expect(logMutate).toHaveBeenCalledWith({
      id: 'h1',
      input: { date: '2026-07-18', done: false },
    })
  })

  it('marks a paused habit and offers resume', () => {
    list([habit({ active: false })])
    renderManager()
    expect(screen.getByText(t.paused.toUpperCase())).toBeInTheDocument()
    fireEvent.click(within(openMenu()).getByText(t.resume))
    expect(updateMutate).toHaveBeenCalledWith({
      id: 'h1',
      input: { active: true },
    })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('pauses an active habit from the menu', () => {
    list([habit()])
    renderManager()
    fireEvent.click(within(openMenu()).getByText(t.pause))
    expect(updateMutate).toHaveBeenCalledWith({
      id: 'h1',
      input: { active: false },
    })
  })

  it('deletes a habit from the menu', () => {
    list([habit()])
    renderManager()
    fireEvent.click(within(openMenu()).getByText(t.delete))
    expect(deleteMutate).toHaveBeenCalledWith('h1')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('closes the menu from the backdrop', () => {
    list([habit()])
    const { container } = renderManager()
    openMenu()
    fireEvent.click(container.querySelector('.fixed.inset-0') as HTMLElement)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('edits a habit in place, saves, and cancels', () => {
    list([habit()])
    renderManager()
    fireEvent.click(within(openMenu()).getByText(t.edit))
    expect(screen.getByTestId('habit-form')).toHaveTextContent('Meditate')

    fireEvent.click(screen.getByText('submit form'))
    expect(updateMutate).toHaveBeenCalledWith(
      { id: 'h1', input: { title: 'X' } },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
    fireEvent.click(screen.getByText('cancel form'))
    expect(screen.queryByTestId('habit-form')).toBeNull()
    expect(screen.getByText('Meditate')).toBeInTheDocument()
  })
})
