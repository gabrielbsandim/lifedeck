import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { ApiError } from '@/lib/api/client'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { AssistantChat } from '@/components/assistant-chat'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

type Reply = { text: string; actions: unknown[] }
const mutateAsync = vi.fn<(payload: unknown) => Promise<Reply>>()
const clearMutate = vi.fn()
const sendState = { isPending: false, step: null as { tool: string } | null }
const historyState = {
  isSuccess: true,
  isFetching: false,
  isPending: false,
  data: [] as { role: 'user' | 'assistant'; text: string }[],
}

vi.mock('@/lib/api/use-assistant', () => ({
  useSendAssistantMessage: () => ({ ...sendState, mutateAsync }),
  useAssistantHistory: () => historyState,
  useClearAssistantHistory: () => ({ mutate: clearMutate }),
}))

const en = getMessages('en')
const t = en.assistant
const cards = t.cards

function renderChat(locale: 'en' | 'pt' = 'en') {
  return render(
    <MessagesProvider locale={locale} messages={getMessages(locale)}>
      <AssistantChat />
    </MessagesProvider>,
  )
}

function type(value: string) {
  fireEvent.change(screen.getByPlaceholderText(t.inputPlaceholder), {
    target: { value },
  })
}

async function say(text: string) {
  type(text)
  await act(async () => {
    fireEvent.click(screen.getByLabelText(t.send))
  })
}

function reply(actions: { tool: string; input?: unknown; result?: unknown }[]) {
  mutateAsync.mockResolvedValueOnce({
    text: '',
    actions: actions.map(a => ({ input: {}, result: {}, ...a })),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  sendState.isPending = false
  sendState.step = null
  historyState.isSuccess = true
  historyState.isFetching = false
  historyState.isPending = false
  historyState.data = []
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AssistantChat sending', () => {
  it('sends on Enter and clears the field', async () => {
    mutateAsync.mockResolvedValueOnce({ text: 'Hi there', actions: [] })
    renderChat()
    type('  hello  ')
    await act(async () => {
      fireEvent.keyDown(screen.getByPlaceholderText(t.inputPlaceholder), {
        key: 'Enter',
      })
    })
    expect(mutateAsync).toHaveBeenCalledWith({ text: 'hello', locale: 'en' })
    expect(await screen.findByText('Hi there')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(t.inputPlaceholder)).toHaveValue('')
  })

  it('does not send on Shift+Enter or other keys', () => {
    renderChat()
    type('hello')
    const input = screen.getByPlaceholderText(t.inputPlaceholder)
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(input, { key: 'a' })
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('does not send a blank message', () => {
    renderChat()
    type('   ')
    fireEvent.keyDown(screen.getByPlaceholderText(t.inputPlaceholder), {
      key: 'Enter',
    })
    expect(mutateAsync).not.toHaveBeenCalled()
    expect(screen.getByLabelText(t.recordAudio)).toBeInTheDocument()
  })

  it('ignores a send while a reply is pending and shows the typing status', () => {
    sendState.isPending = true
    renderChat()
    expect(screen.getByText(t.statusTyping)).toBeInTheDocument()
    type('again')
    expect(screen.getByLabelText(t.send)).toBeDisabled()
    fireEvent.keyDown(screen.getByPlaceholderText(t.inputPlaceholder), {
      key: 'Enter',
    })
    expect(mutateAsync).not.toHaveBeenCalled()
    expect(screen.getByLabelText(t.attach)).toBeDisabled()
  })

  it('shows the working status while a tool runs', () => {
    sendState.isPending = true
    sendState.step = { tool: 'addTask' }
    renderChat()
    expect(screen.getByText(t.statusWorking)).toBeInTheDocument()
  })

  it('shows the online status when idle', () => {
    renderChat()
    expect(screen.getByText(t.statusOnline)).toBeInTheDocument()
  })

  it('shows the guest upsell and routes to settings', async () => {
    mutateAsync.mockRejectedValueOnce(
      new ApiError(401, 'REGISTRATION_REQUIRED', 'no'),
    )
    renderChat()
    await say('hi')
    expect(await screen.findByText(t.guestTitle)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t.guestAction }))
    expect(push).toHaveBeenCalledWith('/settings')
  })

  it('shows the quota upsell and routes to billing', async () => {
    mutateAsync.mockRejectedValueOnce(
      new ApiError(429, 'QUOTA_EXCEEDED', 'limit'),
    )
    renderChat()
    await say('hi')
    expect(await screen.findByText(t.quotaTitle)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t.upgrade }))
    expect(push).toHaveBeenCalledWith('/settings/billing')
  })

  it('locks the input after a 403', async () => {
    mutateAsync.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'no'))
    renderChat()
    await say('hi')
    expect(await screen.findByText(t.lockedTitle)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(t.inputPlaceholder)).toBeDisabled()
    expect(screen.getByLabelText(t.recordAudio)).toBeDisabled()
  })

  it('shows a generic error, then retries the last turn without a duplicate bubble', async () => {
    mutateAsync.mockRejectedValueOnce(new Error('network'))
    renderChat()
    await say('hello')
    expect(await screen.findByText(t.errorTitle)).toBeInTheDocument()

    mutateAsync.mockResolvedValueOnce({ text: 'Back online', actions: [] })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t.retry }))
    })
    expect(await screen.findByText('Back online')).toBeInTheDocument()
    expect(screen.queryByText(t.errorTitle)).toBeNull()
    expect(screen.getAllByText('hello')).toHaveLength(1)
    expect(mutateAsync).toHaveBeenLastCalledWith({
      text: 'hello',
      locale: 'en',
    })
  })

  it('clears the conversation, the lock and the field', async () => {
    mutateAsync.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'no'))
    renderChat()
    await say('hi')
    await screen.findByText(t.lockedTitle)

    fireEvent.click(screen.getByRole('button', { name: t.newConversation }))
    expect(clearMutate).toHaveBeenCalledTimes(1)
    expect(screen.getByText(t.welcomeTitle)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(t.inputPlaceholder)).toBeEnabled()
  })

  it('scrolls the thread to the bottom when it grows', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    mutateAsync.mockResolvedValueOnce({ text: 'ok', actions: [] })
    renderChat()
    await say('hi')
    await screen.findByText('ok')
    expect(scroll).toHaveBeenCalled()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('waits for a fresh history fetch before seeding the thread', () => {
    historyState.isFetching = true
    historyState.data = [{ role: 'assistant', text: 'stale turn' }]
    renderChat()
    expect(screen.queryByText('stale turn')).toBeNull()
  })

  it('hides the intro while history is loading', () => {
    historyState.isPending = true
    historyState.isSuccess = false
    renderChat()
    expect(screen.queryByText(t.welcomeTitle)).toBeNull()
  })

  it('keeps the live thread when history arrives after a message', async () => {
    historyState.isSuccess = false
    historyState.isPending = false
    mutateAsync.mockResolvedValueOnce({ text: 'live reply', actions: [] })
    const { rerender } = renderChat()
    await say('first')
    await screen.findByText('live reply')

    historyState.isSuccess = true
    historyState.data = [{ role: 'assistant', text: 'old turn' }]
    rerender(
      <MessagesProvider locale="en" messages={en}>
        <AssistantChat />
      </MessagesProvider>,
    )
    expect(screen.queryByText('old turn')).toBeNull()
    expect(screen.getByText('live reply')).toBeInTheDocument()
  })
})

describe('AssistantChat image', () => {
  it('ignores an empty file selection', () => {
    const { container } = renderChat()
    const input = container.querySelector('input[type="file"]')
    fireEvent.change(input as HTMLInputElement, { target: { files: [] } })
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('opens the file picker from the attach button', () => {
    const { container } = renderChat()
    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    const click = vi.spyOn(input, 'click')
    fireEvent.click(screen.getByLabelText(t.attach))
    expect(click).toHaveBeenCalled()
  })
})

describe('AssistantChat action cards', () => {
  it('renders an event card with its time', async () => {
    reply([
      {
        tool: 'addEvent',
        input: { title: 'Dentist', startsAt: '2026-07-28T18:30:00.000Z' },
      },
    ])
    renderChat()
    await say('book')
    expect(await screen.findByText(cards.eventScheduled)).toBeInTheDocument()
    expect(screen.getByText('Dentist')).toBeInTheDocument()
    expect(screen.getByText(/Jul 28/)).toBeInTheDocument()
  })

  it('renders an event card without a time when the date is invalid', async () => {
    reply([{ tool: 'addEvent', input: { title: 'Dentist', startsAt: 'nope' } }])
    renderChat()
    await say('book')
    expect(await screen.findByText('Dentist')).toBeInTheDocument()
    expect(screen.queryByText(/Jul/)).toBeNull()
  })

  it.each([
    [{ kind: 'daily' }, en.habits.daily],
    [{ kind: 'weekdays', weekdays: [1] }, en.habits.weekdays],
    [{ kind: 'times_per_week', count: 3 }, `3 ${en.habits.timesPerWeekUnit}`],
  ])('renders a habit card with cadence %j', async (cadence, label) => {
    reply([{ tool: 'addHabit', input: { title: 'Read', cadence } }])
    renderChat()
    await say('habit')
    expect(await screen.findByText(cards.habitCreated)).toBeInTheDocument()
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('renders a habit card without a subtitle for an unknown cadence', async () => {
    reply([
      { tool: 'addHabit', input: { title: 'Read', cadence: { kind: 'odd' } } },
    ])
    renderChat()
    await say('habit')
    expect(await screen.findByText('Read')).toBeInTheDocument()
    expect(screen.queryByText(en.habits.daily)).toBeNull()
  })

  it('renders a habit card when the input is not an object', async () => {
    reply([{ tool: 'addHabit', input: 'junk', result: 'junk' }])
    renderChat()
    await say('habit')
    expect(await screen.findByText(cards.habitCreated)).toBeInTheDocument()
  })

  it('renders a list card that opens the lists page', async () => {
    reply([{ tool: 'createList', input: { title: 'Groceries' } }])
    renderChat()
    await say('list')
    expect(await screen.findByText('Groceries')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: cards.openList }))
    expect(push).toHaveBeenCalledWith('/lists')
  })

  it('renders today with done and open tasks and opens the day', async () => {
    reply([
      {
        tool: 'getToday',
        result: {
          tasks: [
            { title: 'Pay rent', status: 'done' },
            { title: 'Call mom', status: 'completed' },
            { title: 'Run', status: 'open' },
            'junk',
          ],
        },
      },
    ])
    renderChat()
    await say('today')
    expect(await screen.findByText(cards.today)).toBeInTheDocument()
    expect(screen.getByText('Pay rent')).toHaveClass('line-through')
    expect(screen.getByText('Call mom')).toHaveClass('line-through')
    expect(screen.getByText('Run')).not.toHaveClass('line-through')
    fireEvent.click(screen.getByRole('button', { name: cards.openDay }))
    expect(push).toHaveBeenCalledWith('/')
  })

  it('renders an empty today', async () => {
    reply([{ tool: 'getToday', result: {} }])
    renderChat()
    await say('today')
    expect(await screen.findByText(cards.noEvents)).toBeInTheDocument()
  })

  it('renders the weather with temperature and condition', async () => {
    reply([
      {
        tool: 'getWeather',
        result: {
          ok: true,
          forecast: {
            location: 'Recife',
            current: { temperatureC: 28.4, condition: 'Sunny' },
          },
        },
      },
    ])
    renderChat()
    await say('weather')
    expect(await screen.findByText('Recife')).toBeInTheDocument()
    expect(screen.getByText('28°')).toBeInTheDocument()
    expect(screen.getByText('Sunny')).toBeInTheDocument()
  })

  it('renders weather without current conditions as a placeholder', async () => {
    reply([
      {
        tool: 'getWeather',
        result: { ok: true, forecast: { location: 'Recife' } },
      },
    ])
    renderChat()
    await say('weather')
    expect(await screen.findByText('--')).toBeInTheDocument()
  })

  it('renders no weather card when the lookup failed', async () => {
    reply([{ tool: 'getWeather', result: { ok: false } }])
    renderChat()
    await say('weather')
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
    expect(screen.queryByText('--')).toBeNull()
  })

  it('renders a free slot with start and end', async () => {
    reply([
      {
        tool: 'findTime',
        result: {
          slots: [
            {
              startsAt: '2026-07-28T18:30:00.000Z',
              endsAt: '2026-07-28T19:30:00.000Z',
            },
          ],
        },
      },
    ])
    renderChat()
    await say('free')
    expect(await screen.findByText(cards.freeSlot)).toBeInTheDocument()
    expect(screen.getByText(/Jul 28.* – /)).toBeInTheDocument()
  })

  it('renders a free slot with only a start, and with a bad end', async () => {
    reply([
      {
        tool: 'findTime',
        result: { slots: [{ startsAt: '2026-07-28T18:30:00.000Z' }] },
      },
    ])
    reply([
      {
        tool: 'findTime',
        result: {
          slots: [{ startsAt: '2026-07-29T18:30:00.000Z', endsAt: 'bad' }],
        },
      },
    ])
    renderChat()
    await say('one')
    await screen.findByText(/Jul 28/)
    await say('two')
    expect(await screen.findByText(/Jul 29/)).toBeInTheDocument()
    expect(screen.queryByText(/Jul 29.* – /)).toBeNull()
    expect(screen.queryByText(/Jul 28.* – /)).toBeNull()
  })

  it('renders a free slot card with no slots and ignores an unknown tool', async () => {
    reply([{ tool: 'findTime', result: { slots: [] } }, { tool: 'mystery' }])
    renderChat()
    await say('free')
    expect(await screen.findByText(cards.freeSlot)).toBeInTheDocument()
  })

  it('renders a free slot with an unparseable start as empty', async () => {
    reply([{ tool: 'findTime', result: { slots: [{ startsAt: 'bad' }] } }])
    renderChat()
    await say('free')
    expect(await screen.findByText(cards.freeSlot)).toBeInTheDocument()
  })

  it('renders a task card with no title as empty', async () => {
    reply([{ tool: 'addTask', input: { title: '   ' } }])
    renderChat()
    await say('task')
    expect(await screen.findByText(cards.taskAdded)).toBeInTheDocument()
  })
})

describe('AssistantChat voice', () => {
  class FakeRecorder {
    static last: FakeRecorder
    mimeType = 'audio/webm'
    ondataavailable: ((event: { data: Blob }) => void) | null = null
    onstop: (() => void) | null = null
    constructor(public stream: unknown) {
      FakeRecorder.last = this
    }
    start() {}
    stop() {
      this.onstop?.()
    }
  }
  const stopTrack = vi.fn()
  const getUserMedia = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    stopTrack.mockClear()
    getUserMedia.mockReset()
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] })
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    })
  })

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'mediaDevices')
  })

  async function startRecording() {
    await act(async () => {
      fireEvent.click(screen.getByLabelText(t.recordAudio))
    })
  }

  it('records, counts seconds, and sends the voice note', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mutateAsync.mockResolvedValueOnce({ text: 'Heard you', actions: [] })
    renderChat()
    await startRecording()
    expect(screen.getByText(/0:00/)).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(65_000)
    })
    expect(screen.getByText(/1:05/)).toBeInTheDocument()

    act(() => {
      FakeRecorder.last.ondataavailable?.({ data: new Blob(['x']) })
      FakeRecorder.last.ondataavailable?.({ data: new Blob([]) })
    })
    await act(async () => {
      fireEvent.click(screen.getByLabelText(t.sendAudio))
    })

    expect(await screen.findByText('Heard you')).toBeInTheDocument()
    expect(screen.getByText(t.voiceMessage)).toBeInTheDocument()
    expect(mutateAsync).toHaveBeenCalledWith({
      audio: expect.any(Blob),
      locale: 'en',
    })
    expect(stopTrack).toHaveBeenCalled()
    expect(screen.queryByLabelText(t.sendAudio)).toBeNull()
    vi.useRealTimers()
  })

  it('discards the recording when cancelled', async () => {
    renderChat()
    await startRecording()
    act(() => {
      FakeRecorder.last.ondataavailable?.({ data: new Blob(['x']) })
    })
    await act(async () => {
      fireEvent.click(screen.getByLabelText(t.cancel))
    })
    expect(mutateAsync).not.toHaveBeenCalled()
    expect(screen.getByLabelText(t.recordAudio)).toBeInTheDocument()
  })

  it('does not send an empty recording', async () => {
    renderChat()
    await startRecording()
    await act(async () => {
      fireEvent.click(screen.getByLabelText(t.sendAudio))
    })
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('alerts when the microphone is denied', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    getUserMedia.mockRejectedValueOnce(new Error('denied'))
    renderChat()
    await startRecording()
    expect(alert).toHaveBeenCalledWith(t.micUnavailable)
    alert.mockRestore()
  })

  it('alerts when the browser has no microphone API', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    Reflect.deleteProperty(navigator, 'mediaDevices')
    renderChat()
    await startRecording()
    expect(alert).toHaveBeenCalledWith(t.micUnavailable)
    alert.mockRestore()
  })

  it('stops the timer when unmounted mid-recording', async () => {
    const clear = vi.spyOn(globalThis, 'clearInterval')
    const { unmount } = renderChat()
    await startRecording()
    unmount()
    expect(clear).toHaveBeenCalled()
    clear.mockRestore()
  })
})

describe('AssistantChat locale', () => {
  it('sends the active locale', async () => {
    mutateAsync.mockResolvedValueOnce({ text: 'oi', actions: [] })
    renderChat('pt')
    const input = screen.getByPlaceholderText(
      getMessages('pt').assistant.inputPlaceholder,
    )
    fireEvent.change(input, { target: { value: 'olá' } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    expect(mutateAsync).toHaveBeenCalledWith({ text: 'olá', locale: 'pt' })
  })
})
