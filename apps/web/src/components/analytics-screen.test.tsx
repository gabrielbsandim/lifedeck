import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import type { AnalyticsView } from '@lifedeck/application'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { createWrapper } from '@/lib/api/test-utils'
import { AnalyticsScreen } from '@/components/analytics-screen'

const en = getMessages('en')

const VIEW: AnalyticsView = {
  from: '2026-06-16',
  to: '2026-06-22',
  totalTasks: 10,
  totalCompleted: 7,
  completionRate: 0.7,
  currentStreak: 3,
  days: Array.from({ length: 7 }, (_, index) => ({
    date: `2026-06-${16 + index}`,
    total: 2,
    completed: 1,
  })),
  habits: {
    active: 2,
    completions: 9,
    bestStreak: 5,
    consistency: 0.75,
    items: [
      {
        id: 'h1',
        title: 'Meditate',
        currentStreak: 5,
        completions: 6,
        expected: 7,
      },
      {
        id: 'h2',
        title: 'Read',
        currentStreak: 0,
        completions: 3,
        expected: 7,
      },
    ],
  },
}

function stubAnalytics(view: AnalyticsView) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: view }),
    })),
  )
}

function renderScreen() {
  const { Wrapper } = createWrapper()
  return render(
    <Wrapper>
      <MessagesProvider locale="en" messages={en}>
        <AnalyticsScreen />
      </MessagesProvider>
    </Wrapper>,
  )
}

describe('AnalyticsScreen habits section', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders the habit consistency and per-habit breakdown', async () => {
    stubAnalytics(VIEW)
    renderScreen()

    expect(
      await screen.findByText(en.analytics.habitsTitle),
    ).toBeInTheDocument()
    expect(screen.getByText('75%')).toBeInTheDocument()
    expect(screen.getByText('Meditate')).toBeInTheDocument()
    expect(screen.getByText('Read')).toBeInTheDocument()
    expect(
      screen.getByText(`6 ${en.analytics.expectedOf} 7`),
    ).toBeInTheDocument()
  })

  it('shows an empty state when there are no active habits', async () => {
    stubAnalytics({
      ...VIEW,
      habits: {
        active: 0,
        completions: 0,
        bestStreak: 0,
        consistency: 0,
        items: [],
      },
    })
    renderScreen()

    expect(
      await screen.findByText(en.analytics.habitsEmpty),
    ).toBeInTheDocument()
  })
})

describe('AnalyticsScreen overview', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the loading skeleton, then the streak and tasks done', async () => {
    stubAnalytics(VIEW)
    const { container } = renderScreen()
    expect(container.querySelector('.h-72')).toBeInTheDocument()

    expect(await screen.findByText(en.analytics.dayStreak)).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
  })

  it('shows the error state when the request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: 'boom' } }),
      })),
    )
    renderScreen()
    expect(await screen.findByText(en.common.error)).toBeInTheDocument()
  })

  it('shows the empty chart message when no day has tasks', async () => {
    stubAnalytics({
      ...VIEW,
      days: VIEW.days.map(day => ({ ...day, total: 0, completed: 0 })),
    })
    renderScreen()
    expect(await screen.findByText(en.analytics.empty)).toBeInTheDocument()
    expect(screen.getByText('0%')).toBeInTheDocument()
  })

  it('shows a positive trend when the second half completes more', async () => {
    stubAnalytics({
      ...VIEW,
      days: VIEW.days.map((day, index) => ({
        ...day,
        completed: index < 3 ? 1 : 2,
      })),
    })
    renderScreen()
    expect(await screen.findByText('+167%')).toBeInTheDocument()
  })

  it('shows a negative trend when the second half completes less', async () => {
    stubAnalytics({
      ...VIEW,
      days: VIEW.days.map((day, index) => ({
        ...day,
        completed: index < 3 ? 2 : 1,
      })),
    })
    renderScreen()
    expect(await screen.findByText('-33%')).toBeInTheDocument()
  })

  it('hides the trend when the first half has no completions', async () => {
    stubAnalytics({
      ...VIEW,
      days: VIEW.days.map((day, index) => ({
        ...day,
        completed: index < 3 ? 0 : 2,
      })),
    })
    renderScreen()
    await screen.findByText(en.analytics.dayStreak)
    expect(screen.queryByText(/%$/, { selector: '.pb-1' })).toBeNull()
  })

  it('groups the days by month on the monthly tab', async () => {
    const days = [
      { date: '2026-05-30', total: 4, completed: 1 },
      { date: '2026-05-31', total: 4, completed: 1 },
      { date: '2026-06-01', total: 2, completed: 2 },
      { date: '2026-06-02', total: 2, completed: 0 },
    ]
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: { ...VIEW, days } }),
    }))
    vi.stubGlobal('fetch', fetchMock)
    renderScreen()
    await screen.findByText(en.analytics.dayStreak)

    fireEvent.click(screen.getByRole('button', { name: en.analytics.monthly }))
    expect(
      screen.getByRole('button', { name: en.analytics.monthly }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByText('Jun')).toBeInTheDocument()
    expect(screen.getByText('May')).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
  })

  it('groups the days by year on the yearly tab', async () => {
    const days = [
      { date: '2025-12-31', total: 2, completed: 1 },
      { date: '2026-01-01', total: 4, completed: 1 },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ data: { ...VIEW, days } }),
      })),
    )
    renderScreen()
    await screen.findByText(en.analytics.dayStreak)

    fireEvent.click(screen.getByRole('button', { name: en.analytics.yearly }))
    expect(await screen.findByText('2025')).toBeInTheDocument()
    expect(screen.getByText('2026')).toBeInTheDocument()
    expect(screen.getByText('25%')).toBeInTheDocument()
  })

  it('caps a habit bar at 100 percent and handles zero expected', async () => {
    stubAnalytics({
      ...VIEW,
      habits: {
        ...VIEW.habits,
        items: [
          {
            id: 'h1',
            title: 'Over',
            currentStreak: 2,
            completions: 9,
            expected: 7,
          },
          {
            id: 'h2',
            title: 'Fresh',
            currentStreak: 0,
            completions: 0,
            expected: 0,
          },
        ],
      },
    })
    const { container } = renderScreen()
    await screen.findByText('Over')
    const widths = Array.from(
      container.querySelectorAll<HTMLElement>('li .h-full'),
    ).map(bar => bar.style.width)
    expect(widths).toEqual(['100%', '0%'])
  })
})
