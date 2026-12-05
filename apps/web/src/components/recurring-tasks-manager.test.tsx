import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { RecurringTasksManager } from '@/components/recurring-tasks-manager'

type Page = { items: unknown[] }
const list = {
  isPending: false,
  isError: false,
  isSuccess: true,
  hasNextPage: false,
  isFetchingNextPage: false,
  data: { pages: [] as Page[] } as { pages: Page[] } | undefined,
  refetch: vi.fn(),
  fetchNextPage: vi.fn(),
}
const createTask = { mutate: vi.fn(), isPending: false }
const updateTask = { mutate: vi.fn(), isPending: false }
const deleteTask = { mutate: vi.fn() }

vi.mock('@/lib/api/dates', () => ({ todayIso: () => '2026-12-05' }))
vi.mock('@/lib/api/use-recurring-tasks', () => ({
  useRecurringTasks: () => list,
  useCreateRecurringTask: () => createTask,
  useUpdateRecurringTask: () => updateTask,
  useDeleteRecurringTask: () => deleteTask,
}))

const messages = getMessages('en')
const t = messages.recurring

function definition(id: string, title: string, rule: Record<string, unknown>) {
  return {
    id,
    ownerId: 'u1',
    title,
    rule: { interval: 1, startDate: '2026-12-01', ...rule },
    createdAt: '2026-12-01T00:00:00.000Z',
  }
}

function setItems(...items: unknown[]) {
  list.data = { pages: [{ items }] }
}

function renderManager() {
  render(
    <MessagesProvider locale="en" messages={messages}>
      <RecurringTasksManager />
    </MessagesProvider>,
  )
}

describe('RecurringTasksManager', () => {
  beforeEach(() => {
    list.isPending = false
    list.isError = false
    list.isSuccess = true
    list.hasNextPage = false
    list.isFetchingNextPage = false
    list.data = { pages: [] }
    list.refetch.mockReset()
    list.fetchNextPage.mockReset()
    createTask.mutate.mockReset()
    updateTask.mutate.mockReset()
    deleteTask.mutate.mockReset()
  })

  it('shows the empty state and opens the form from its call to action', () => {
    renderManager()

    expect(screen.getByText(t.emptyTitle)).toBeInTheDocument()
    expect(screen.getByText(t.emptyBody)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: t.emptyCta }))

    expect(screen.getByLabelText(t.titlePlaceholder)).toBeInTheDocument()
    expect(screen.queryByText(t.emptyTitle)).not.toBeInTheDocument()
  })

  it('treats missing data as an empty list', () => {
    list.data = undefined

    renderManager()

    expect(screen.getByText(t.emptyTitle)).toBeInTheDocument()
  })

  it('shows skeletons while loading', () => {
    list.isPending = true
    list.isSuccess = false

    renderManager()

    expect(screen.queryByText(t.emptyTitle)).not.toBeInTheDocument()
  })

  it('shows an error with a retry', () => {
    list.isError = true
    list.isSuccess = false

    renderManager()
    fireEvent.click(screen.getByRole('button', { name: messages.common.retry }))

    expect(screen.getByText(messages.common.error)).toBeInTheDocument()
    expect(list.refetch).toHaveBeenCalledTimes(1)
  })

  it('creates a task and closes the form on success', () => {
    createTask.mutate.mockImplementation(
      (_input: unknown, options: { onSuccess: () => void }) =>
        options.onSuccess(),
    )
    renderManager()

    fireEvent.click(screen.getByRole('button', { name: t.add }))
    fireEvent.change(screen.getByLabelText(t.titlePlaceholder), {
      target: { value: 'Water plants' },
    })
    fireEvent.click(screen.getByRole('button', { name: t.save }))

    expect(createTask.mutate).toHaveBeenCalledWith(
      {
        title: 'Water plants',
        rule: { freq: 'daily', interval: 1, startDate: '2026-12-05' },
      },
      expect.any(Object),
    )
    expect(screen.queryByLabelText(t.titlePlaceholder)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: t.add })).toBeInTheDocument()
  })

  it('cancels adding', () => {
    renderManager()

    fireEvent.click(screen.getByRole('button', { name: t.add }))
    fireEvent.click(screen.getByRole('button', { name: t.cancel }))

    expect(screen.queryByLabelText(t.titlePlaceholder)).not.toBeInTheDocument()
  })

  it('describes each rule in plain words', () => {
    setItems(
      definition('1', 'Daily one', { freq: 'daily' }),
      definition('2', 'Every third day', { freq: 'daily', interval: 3 }),
      definition('3', 'Weekly plain', { freq: 'weekly' }),
      definition('4', 'Weekly days', {
        freq: 'weekly',
        byWeekday: [1, 3],
      }),
      definition('5', 'Biweekly', { freq: 'weekly', interval: 2 }),
      definition('6', 'Monthly plain', { freq: 'monthly' }),
      definition('7', 'Monthly day', { freq: 'monthly', byMonthday: 15 }),
      definition('8', 'Bimonthly', { freq: 'monthly', interval: 2 }),
    )

    renderManager()

    const row = (title: string) =>
      screen.getByText(title).closest('li') as HTMLElement
    expect(within(row('Daily one')).getByText(t.daily)).toBeInTheDocument()
    expect(
      within(row('Every third day')).getByText(`${t.interval} 3 ×`),
    ).toBeInTheDocument()
    expect(within(row('Weekly plain')).getByText(t.weekly)).toBeInTheDocument()
    expect(
      within(row('Weekly days')).getByText(`${t.weekly} · Mon, Wed`),
    ).toBeInTheDocument()
    expect(
      within(row('Biweekly')).getByText(`${t.interval} 2 ×`),
    ).toBeInTheDocument()
    expect(
      within(row('Monthly plain')).getByText(t.monthly),
    ).toBeInTheDocument()
    expect(
      within(row('Monthly day')).getByText(`${t.monthly} · 15`),
    ).toBeInTheDocument()
    expect(
      within(row('Bimonthly')).getByText(`${t.interval} 2 ×`),
    ).toBeInTheDocument()
  })

  it('deletes a definition', () => {
    setItems(definition('abc', 'Water plants', { freq: 'daily' }))

    renderManager()
    fireEvent.click(screen.getByRole('button', { name: t.delete }))

    expect(deleteTask.mutate).toHaveBeenCalledWith('abc')
  })

  it('edits a definition in place and saves it', () => {
    updateTask.mutate.mockImplementation(
      (_input: unknown, options: { onSuccess: () => void }) =>
        options.onSuccess(),
    )
    setItems(definition('abc', 'Water plants', { freq: 'daily' }))
    renderManager()

    fireEvent.click(screen.getByRole('button', { name: t.edit }))
    fireEvent.change(screen.getByLabelText(t.titlePlaceholder), {
      target: { value: 'Water ferns' },
    })
    fireEvent.click(screen.getByRole('button', { name: t.save }))

    expect(updateTask.mutate).toHaveBeenCalledWith(
      {
        id: 'abc',
        input: {
          title: 'Water ferns',
          rule: { freq: 'daily', interval: 1, startDate: '2026-12-01' },
        },
      },
      expect.any(Object),
    )
    expect(screen.getByText('Water plants')).toBeInTheDocument()
  })

  it('cancels an edit', () => {
    setItems(definition('abc', 'Water plants', { freq: 'daily' }))
    renderManager()

    fireEvent.click(screen.getByRole('button', { name: t.edit }))
    fireEvent.click(screen.getByRole('button', { name: t.cancel }))

    expect(screen.getByText('Water plants')).toBeInTheDocument()
    expect(screen.queryByLabelText(t.titlePlaceholder)).not.toBeInTheDocument()
  })

  it('loads more pages', () => {
    setItems(definition('abc', 'Water plants', { freq: 'daily' }))
    list.hasNextPage = true

    renderManager()
    fireEvent.click(
      screen.getByRole('button', { name: messages.common.loadMore }),
    )

    expect(list.fetchNextPage).toHaveBeenCalledTimes(1)
  })

  it('disables load more while a page is fetching', () => {
    setItems(definition('abc', 'Water plants', { freq: 'daily' }))
    list.hasNextPage = true
    list.isFetchingNextPage = true

    renderManager()

    expect(
      screen.getByRole('button', { name: messages.common.loadMore }),
    ).toBeDisabled()
  })
})
