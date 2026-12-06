'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '@lifedeck/ui'
import { ApiError } from '@/lib/api/client'
import { useI18n } from '@/lib/i18n/messages-provider'
import {
  useAssistantHistory,
  useClearAssistantHistory,
  useSendAssistantMessage,
  type AssistantAction,
  type AssistantHistoryMessage,
  type AssistantSendInput,
} from '@/lib/api/use-assistant'
import { ChatText } from '@/components/chat-text'
import { CalendarIcon, CheckIcon, SparkleIcon } from '@/components/icons'

// One entry in the visible thread. User turns and the assistant's words are
// text; a photo or a voice note is a media turn; a card is a receipt for a tool
// the assistant ran; error and upsell are system states rendered inline like the
// assistant is speaking.
type ChatItem =
  | { id: string; kind: 'user'; text: string }
  | { id: string; kind: 'user-image'; url: string }
  | { id: string; kind: 'user-voice' }
  | { id: string; kind: 'assistant'; text: string }
  | { id: string; kind: 'card'; action: AssistantAction }
  | { id: string; kind: 'error' }
  | { id: string; kind: 'upsell'; variant: UpsellVariant }

let counter = 0
function nextId(): string {
  counter += 1
  return `item-${counter}`
}

const BCP47: Record<string, string> = {
  en: 'en-US',
  pt: 'pt-BR',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  it: 'it-IT',
}

function historyItem(message: AssistantHistoryMessage): ChatItem {
  return message.role === 'user'
    ? { id: nextId(), kind: 'user', text: message.text }
    : { id: nextId(), kind: 'assistant', text: message.text }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

export function AssistantChat() {
  const { messages, locale } = useI18n()
  const t = messages.assistant
  const router = useRouter()
  const send = useSendAssistantMessage()
  const history = useAssistantHistory()
  const clearHistory = useClearAssistantHistory()

  const [items, setItems] = useState<ChatItem[]>([])
  const [input, setInput] = useState('')
  const [locked, setLocked] = useState(false)
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const lastTurn = useRef<
    { input: AssistantSendInput; optimistic: ChatItem }[]
  >([])
  const fileInput = useRef<HTMLInputElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const shouldSend = useRef(false)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const seeded = useRef(false)

  // Seed once, from a fresh fetch: cached data from an earlier visit would miss
  // the turns sent since, and a later refetch must not wipe the live thread.
  useEffect(() => {
    if (seeded.current || !history.isSuccess || history.isFetching) {
      return
    }
    seeded.current = true
    const restored = history.data.map(historyItem)
    setItems(prev => (prev.length > 0 ? prev : restored))
  }, [history.isSuccess, history.isFetching, history.data])

  const isEmpty = items.length === 0
  const showIntro = isEmpty && !history.isPending
  const pending = send.isPending

  useEffect(() => {
    // Guarded: jsdom (tests) and older engines lack scrollIntoView.
    bottom.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' })
  }, [items, pending])

  // Send one turn (text, image, or voice) and fold the reply into the thread.
  // `optimistic` is the user bubble to show immediately; on a retry it is already
  // in the thread, so pass null to skip re-adding it.
  const runTurn = useCallback(
    async (payload: AssistantSendInput, optimistic: ChatItem | null) => {
      if (pending) {
        return
      }
      if (optimistic) {
        lastTurn.current = [{ input: payload, optimistic }]
      }
      setItems(prev => {
        const cleaned = prev.filter(item => item.kind !== 'error')
        return optimistic ? [...cleaned, optimistic] : cleaned
      })
      try {
        const reply = await send.mutateAsync(payload)
        setItems(prev => {
          const next = [...prev]
          if (reply.text.trim()) {
            next.push({ id: nextId(), kind: 'assistant', text: reply.text })
          }
          for (const action of reply.actions) {
            next.push({ id: nextId(), kind: 'card', action })
          }
          return next
        })
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.code === 'REGISTRATION_REQUIRED'
        ) {
          setItems(prev => [
            ...prev,
            { id: nextId(), kind: 'upsell', variant: 'guest' },
          ])
          return
        }
        if (error instanceof ApiError && error.status === 403) {
          setLocked(true)
          setItems(prev => [
            ...prev,
            { id: nextId(), kind: 'upsell', variant: 'locked' },
          ])
          return
        }
        if (error instanceof ApiError && error.code === 'QUOTA_EXCEEDED') {
          setItems(prev => [
            ...prev,
            { id: nextId(), kind: 'upsell', variant: 'quota' },
          ])
          return
        }
        setItems(prev => [...prev, { id: nextId(), kind: 'error' }])
      }
    },
    [pending, send],
  )

  const dispatch = useCallback(
    (text: string) => {
      const trimmed = text.trim()
      if (!trimmed) {
        return
      }
      setInput('')
      void runTurn(
        { text: trimmed, locale },
        { id: nextId(), kind: 'user', text: trimmed },
      )
    },
    [locale, runTurn],
  )

  function sendImage(file: File) {
    void runTurn(
      { image: file, locale },
      { id: nextId(), kind: 'user-image', url: URL.createObjectURL(file) },
    )
  }

  function onPickImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) {
      sendImage(file)
    }
  }

  function retry() {
    const last = lastTurn.current[0]
    if (last) {
      void runTurn(last.input, null)
    }
  }

  function clearTimer() {
    if (timer.current) {
      clearInterval(timer.current)
      timer.current = null
    }
  }

  async function startRecording() {
    if (pending || locked || !navigator.mediaDevices?.getUserMedia) {
      if (!navigator.mediaDevices?.getUserMedia) {
        window.alert(t.micUnavailable)
      }
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream)
      chunks.current = []
      shouldSend.current = false
      rec.ondataavailable = event => {
        if (event.data.size > 0) {
          chunks.current.push(event.data)
        }
      }
      rec.onstop = () => {
        stream.getTracks().forEach(track => track.stop())
        clearTimer()
        setRecording(false)
        const blob = new Blob(chunks.current, {
          type: rec.mimeType || 'audio/webm',
        })
        if (shouldSend.current && blob.size > 0) {
          void runTurn(
            { audio: blob, locale },
            { id: nextId(), kind: 'user-voice' },
          )
        }
      }
      rec.start()
      recorder.current = rec
      setRecording(true)
      setElapsed(0)
      timer.current = setInterval(() => setElapsed(prev => prev + 1), 1000)
    } catch {
      window.alert(t.micUnavailable)
    }
  }

  function stopRecording(shouldDeliver: boolean) {
    shouldSend.current = shouldDeliver
    recorder.current?.stop()
    recorder.current = null
  }

  useEffect(() => () => clearTimer(), [])

  function onSubmit() {
    void dispatch(input)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      onSubmit()
    }
  }

  function reset() {
    clearHistory.mutate()
    setItems([])
    setInput('')
    setLocked(false)
  }

  const hasText = input.trim().length > 0
  const canSend = hasText && !pending && !locked

  return (
    <div className="flex min-h-[calc(100dvh-9rem)] flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 pb-4">
        <span className="relative flex-none">
          <span className="from-brand-600 flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br to-violet-500">
            <SparkleIcon size={22} className="text-white" />
          </span>
          <span className="border-surface absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 bg-[var(--color-success)]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-ink-900 text-base font-bold">{t.name}</div>
          <div className="text-ink-500 text-[12.5px]">
            {statusLabel(t, pending, send.step !== null)}
          </div>
        </div>
        {!isEmpty && (
          <button
            type="button"
            onClick={reset}
            className="border-line text-ink-600 hover:bg-ink-50 bg-surface flex h-9 items-center gap-1.5 rounded-[10px] border px-3.5 text-[13px] font-semibold"
          >
            {t.newConversation}
          </button>
        )}
      </div>

      {/* Thread */}
      <div
        role="log"
        aria-label={t.name}
        className="flex flex-1 flex-col gap-3"
      >
        {showIntro && (
          <>
            <AssistantRow>
              <div className="text-ink-800 text-[14.5px] leading-snug">
                <p className="font-semibold">{t.welcomeTitle}</p>
                <p className="text-ink-600 mt-1">{t.welcomeBody}</p>
              </div>
            </AssistantRow>
            <div className="flex flex-wrap gap-2 pl-[39px]">
              {Object.values(t.chips).map(chip => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void dispatch(chip)}
                  className="border-brand-200 text-brand-accent-strong hover:bg-brand-50 bg-surface h-9 rounded-full border px-4 text-[13.5px] font-semibold"
                >
                  {chip}
                </button>
              ))}
            </div>
          </>
        )}

        {items.map(item => {
          if (item.kind === 'user') {
            return (
              <div key={item.id} className="flex justify-end">
                <div className="bg-brand-600 max-w-[78%] rounded-2xl rounded-br-sm px-3.5 py-2.5 text-[14.5px] leading-snug text-white">
                  {item.text}
                </div>
              </div>
            )
          }
          if (item.kind === 'user-image') {
            // A background-image div (not <img>) sidesteps next/no-img-element
            // for what is only an outbound thumbnail of the user's own upload.
            return (
              <div key={item.id} className="flex justify-end">
                <div
                  role="img"
                  aria-label={t.photo}
                  className="h-48 w-48 max-w-[70%] rounded-2xl rounded-br-sm bg-cover bg-center"
                  style={{ backgroundImage: `url(${item.url})` }}
                />
              </div>
            )
          }
          if (item.kind === 'user-voice') {
            return (
              <div key={item.id} className="flex justify-end">
                <div className="bg-brand-600 flex max-w-[78%] items-center gap-2.5 rounded-2xl rounded-br-sm px-3.5 py-2.5 text-white">
                  <MicIcon />
                  <span className="text-[12.5px] opacity-90">
                    {t.voiceMessage}
                  </span>
                </div>
              </div>
            )
          }
          if (item.kind === 'assistant') {
            return (
              <AssistantRow key={item.id}>
                <div className="text-ink-800 text-[14.5px] leading-snug">
                  <ChatText text={item.text} />
                </div>
              </AssistantRow>
            )
          }
          if (item.kind === 'card') {
            return (
              <ActionCard
                key={item.id}
                action={item.action}
                messages={messages}
                locale={locale}
                onOpenLists={() => router.push('/lists')}
                onOpenToday={() => router.push('/')}
              />
            )
          }
          if (item.kind === 'error') {
            return (
              <AssistantRow key={item.id} tone="danger">
                <div className="text-ink-700 text-[14.5px] leading-snug">
                  {t.errorTitle}
                </div>
                <button
                  type="button"
                  onClick={retry}
                  className="bg-brand-600 hover:bg-brand-700 mt-2.5 h-9 rounded-[11px] px-4 text-[13.5px] font-semibold text-white"
                >
                  {t.retry}
                </button>
              </AssistantRow>
            )
          }
          return (
            <UpsellCard
              key={item.id}
              variant={item.variant}
              messages={messages}
              onAction={() => router.push(UPSELL_ROUTE[item.variant])}
            />
          )
        })}

        {pending && (
          <AssistantRow>
            <div className="flex items-center gap-1.5">
              {[0, 0.18, 0.36].map(delay => (
                <span
                  key={delay}
                  className="bg-ink-300 h-[7px] w-[7px] rounded-full"
                  style={{
                    animation: 'ld-typing 1.2s infinite ease-in-out',
                    animationDelay: `${delay}s`,
                  }}
                />
              ))}
            </div>
          </AssistantRow>
        )}
        <div ref={bottom} />
      </div>

      {/* Input */}
      <div className="bg-bg/95 sticky bottom-24 z-10 -mx-4 mt-3 px-4 py-3 backdrop-blur sm:-mx-5 sm:px-5 lg:bottom-4">
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          onChange={onPickImage}
          className="hidden"
          aria-hidden
          tabIndex={-1}
        />
        {recording ? (
          <div className="flex h-12 items-center gap-3">
            <button
              type="button"
              onClick={() => stopRecording(false)}
              aria-label={t.cancel}
              className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10"
            >
              <TrashIcon />
            </button>
            <span
              className="h-2.5 w-2.5 flex-none rounded-full bg-[var(--color-danger)]"
              style={{ animation: 'ld-typing 1.2s infinite ease-in-out' }}
            />
            <span className="text-ink-700 flex-1 text-[14px] font-semibold tabular-nums">
              {t.recording} {formatElapsed(elapsed)}
            </span>
            <button
              type="button"
              onClick={() => stopRecording(true)}
              aria-label={t.sendAudio}
              className="bg-brand-600 hover:bg-brand-700 flex h-12 w-12 flex-none items-center justify-center rounded-full text-white"
            >
              <SendIcon />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={pending || locked}
              aria-label={t.attach}
              className="text-ink-500 hover:bg-ink-50 flex h-11 w-11 flex-none items-center justify-center rounded-full disabled:opacity-40"
            >
              <ImageIcon />
            </button>
            <input
              value={input}
              onChange={event => setInput(event.target.value)}
              onKeyDown={onKeyDown}
              disabled={locked}
              placeholder={t.inputPlaceholder}
              aria-label={t.inputPlaceholder}
              className="border-line text-ink-800 focus:border-brand-500 bg-surface h-12 flex-1 rounded-full border-[1.5px] px-5 text-[14.5px] outline-none disabled:opacity-60"
            />
            {hasText ? (
              <button
                type="button"
                onClick={onSubmit}
                disabled={!canSend}
                aria-label={t.send}
                className="bg-brand-600 enabled:hover:bg-brand-700 flex h-12 w-12 flex-none items-center justify-center rounded-full text-white transition disabled:opacity-40"
              >
                <SendIcon />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startRecording()}
                disabled={pending || locked}
                aria-label={t.recordAudio}
                className="bg-brand-50 text-brand-accent-strong hover:bg-brand-100 flex h-12 w-12 flex-none items-center justify-center rounded-full disabled:opacity-40"
              >
                <MicIcon />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function statusLabel(
  t: Messages['assistant'],
  pending: boolean,
  working: boolean,
): string {
  if (!pending) {
    return t.statusOnline
  }
  return working ? t.statusWorking : t.statusTyping
}

function formatElapsed(seconds: number): string {
  const mm = Math.floor(seconds / 60)
  const ss = seconds % 60
  return `${mm}:${ss.toString().padStart(2, '0')}`
}

function AssistantRow({
  children,
  tone = 'brand',
}: {
  children: React.ReactNode
  tone?: 'brand' | 'danger'
}) {
  return (
    <div className="flex items-end gap-2.5">
      <span
        className={cn(
          'flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full',
          tone === 'danger'
            ? 'bg-[var(--color-danger)]/12 text-[var(--color-danger)]'
            : 'from-brand-600 bg-gradient-to-br to-violet-500 text-white',
        )}
      >
        {tone === 'danger' ? <AlertIcon /> : <SparkleIcon size={16} />}
      </span>
      <div className="border-line bg-surface max-w-[78%] rounded-2xl rounded-bl-sm border px-3.5 py-2.5 shadow-sm">
        {children}
      </div>
    </div>
  )
}

type Messages = ReturnType<typeof useI18n>['messages']

function ActionCard({
  action,
  messages,
  locale,
  onOpenLists,
  onOpenToday,
}: {
  action: AssistantAction
  messages: Messages
  locale: string
  onOpenLists: () => void
  onOpenToday: () => void
}) {
  const c = messages.assistant.cards
  const input = isRecord(action.input) ? action.input : {}
  const result = isRecord(action.result) ? action.result : {}

  const shell = (children: React.ReactNode) => (
    <div className="flex items-start gap-2.5">
      <span className="from-brand-600 flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full bg-gradient-to-br to-violet-500 text-white">
        <SparkleIcon size={16} />
      </span>
      <div
        className="border-line bg-surface w-full max-w-[80%] min-w-0 overflow-hidden rounded-2xl border shadow-md"
        style={{ animation: 'ld-up 0.28s cubic-bezier(0.2,0,0,1)' }}
      >
        {children}
      </div>
    </div>
  )

  if (action.tool === 'addTask') {
    return shell(
      <CardHeadline
        label={c.taskAdded}
        title={str(input.title) ?? ''}
        tint="success"
        icon={<CheckIcon size={17} className="text-[var(--color-success)]" />}
      />,
    )
  }

  if (action.tool === 'addEvent') {
    return shell(
      <CardHeadline
        label={c.eventScheduled}
        title={str(input.title) ?? ''}
        subtitle={formatWhen(str(input.startsAt), locale)}
        tint="brand"
        icon={<CalendarIcon />}
      />,
    )
  }

  if (action.tool === 'addHabit') {
    return shell(
      <CardHeadline
        label={c.habitCreated}
        title={str(input.title) ?? ''}
        subtitle={cadenceLabel(input.cadence, messages)}
        tint="warning"
        icon={<FlameIcon />}
      />,
    )
  }

  if (action.tool === 'createList') {
    return shell(
      <>
        <CardHeadline
          label={c.listCreated}
          title={str(input.title) ?? ''}
          tint="violet"
          icon={<ListIcon />}
        />
        <CardButton label={c.openList} onClick={onOpenLists} />
      </>,
    )
  }

  if (action.tool === 'getToday') {
    const tasks = Array.isArray(result.tasks) ? result.tasks : []
    return shell(
      <>
        <div className="px-3.5 pt-3.5">
          <div className="text-brand-accent-strong text-[11px] font-bold tracking-[0.05em]">
            {c.today}
          </div>
        </div>
        <div className="px-3.5 pt-1 pb-1.5">
          {tasks.length === 0 ? (
            <div className="text-ink-500 py-1 text-[13px]">{c.noEvents}</div>
          ) : (
            tasks.map((task, index) => {
              const item = isRecord(task) ? task : {}
              const done = item.status === 'done' || item.status === 'completed'
              return (
                <div key={index} className="flex items-center gap-2.5 py-1">
                  <span
                    className={cn(
                      'flex h-[18px] w-[18px] flex-none items-center justify-center rounded-md border-2',
                      done
                        ? 'border-transparent bg-[var(--color-success)] text-white'
                        : 'border-ink-200',
                    )}
                  >
                    {done && <CheckIcon size={10} className="text-white" />}
                  </span>
                  <span
                    className={cn(
                      'text-[14px]',
                      done ? 'text-ink-400 line-through' : 'text-ink-700',
                    )}
                  >
                    {str(item.title) ?? ''}
                  </span>
                </div>
              )
            })
          )}
        </div>
        <CardButton label={c.openDay} onClick={onOpenToday} />
      </>,
    )
  }

  if (action.tool === 'getWeather') {
    return renderWeather(result, shell)
  }

  if (action.tool === 'findTime') {
    const slots = Array.isArray(result.slots) ? result.slots : []
    const first = isRecord(slots[0]) ? slots[0] : null
    return shell(
      <div className="p-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-[9px] bg-[var(--color-success)]/15 text-[var(--color-success)]">
            <ClockIcon />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold tracking-[0.05em] text-[var(--color-success)]">
              {c.freeSlot}
            </div>
            <div className="text-ink-900 mt-0.5 text-[15px] font-semibold">
              {first
                ? formatSlot(str(first.startsAt), str(first.endsAt), locale)
                : ''}
            </div>
          </div>
        </div>
      </div>,
    )
  }

  return null
}

function renderWeather(
  result: Record<string, unknown>,
  shell: (children: React.ReactNode) => React.ReactElement,
): React.ReactElement | null {
  if (result.ok !== true || !isRecord(result.forecast)) {
    return null
  }
  const forecast = result.forecast
  const current = isRecord(forecast.current) ? forecast.current : null
  const temp =
    current && typeof current.temperatureC === 'number'
      ? `${Math.round(current.temperatureC)}°`
      : '--'
  return shell(
    <div className="bg-gradient-to-br from-sky-500 to-indigo-500 p-[18px] text-white">
      <div className="text-[12.5px] opacity-85">{str(forecast.location)}</div>
      <div className="mt-0.5 text-4xl font-extrabold tracking-[-0.03em]">
        {temp}
      </div>
      {current && (
        <div className="text-[13.5px] opacity-90">{str(current.condition)}</div>
      )}
    </div>,
  )
}

function CardHeadline({
  label,
  title,
  subtitle,
  tint,
  icon,
}: {
  label: string
  title: string
  subtitle?: string | null
  tint: 'success' | 'brand' | 'warning' | 'violet'
  icon: React.ReactNode
}) {
  const tints: Record<typeof tint, string> = {
    success: 'bg-[var(--color-success)]/15 text-[var(--color-success)]',
    brand: 'bg-brand-100 text-brand-accent',
    warning: 'bg-[var(--color-warning)]/18 text-[var(--color-warning)]',
    violet: 'bg-violet-soft text-violet-500',
  }
  const labelTints: Record<typeof tint, string> = {
    success: 'text-[var(--color-success)]',
    brand: 'text-brand-accent',
    warning: 'text-[var(--color-warning)]',
    violet: 'text-violet-500',
  }
  return (
    <div className="flex items-start gap-2.5 p-3.5">
      <span
        className={cn(
          'flex h-[30px] w-[30px] flex-none items-center justify-center rounded-[9px]',
          tints[tint],
        )}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div
          className={cn(
            'text-[11px] font-bold tracking-[0.05em]',
            labelTints[tint],
          )}
        >
          {label}
        </div>
        <div className="text-ink-900 mt-0.5 text-[15px] font-semibold">
          {title}
        </div>
        {subtitle && (
          <div className="text-ink-500 mt-0.5 text-[13px]">{subtitle}</div>
        )}
      </div>
    </div>
  )
}

function CardButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="border-line text-brand-accent hover:bg-brand-50 h-11 w-full border-t text-[13.5px] font-semibold"
    >
      {label}
    </button>
  )
}

type UpsellVariant = 'locked' | 'quota' | 'guest'

const UPSELL_ROUTE = {
  locked: '/settings/billing',
  quota: '/settings/billing',
  guest: '/settings',
} as const

function upsellCopy(t: Messages['assistant'], variant: UpsellVariant) {
  switch (variant) {
    case 'locked':
      return { title: t.lockedTitle, body: t.lockedBody, action: t.upgrade }
    case 'quota':
      return { title: t.quotaTitle, body: t.quotaBody, action: t.upgrade }
    case 'guest':
      return { title: t.guestTitle, body: t.guestBody, action: t.guestAction }
  }
}

function UpsellCard({
  variant,
  messages,
  onAction,
}: {
  variant: UpsellVariant
  messages: Messages
  onAction: () => void
}) {
  const t = messages.assistant
  const copy = upsellCopy(t, variant)
  return (
    <div className="from-brand-600 flex items-center gap-4 rounded-[18px] bg-gradient-to-br to-violet-500 p-[22px] text-white">
      <div className="min-w-0 flex-1">
        <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-white/20 px-2.5 text-[11px] font-bold tracking-[0.04em]">
          {t.planBadge}
        </span>
        <div className="mt-2 text-lg font-bold">{copy.title}</div>
        <p className="mt-1 max-w-[400px] text-[13.5px] leading-snug text-white/85">
          {copy.body}
        </p>
      </div>
      <button
        type="button"
        onClick={onAction}
        className="text-brand-700 h-[42px] flex-none rounded-full bg-white px-5 text-[14px] font-semibold shadow-md"
      >
        {copy.action}
      </button>
    </div>
  )
}

function formatWhen(iso: string | null, locale: string): string | null {
  if (!iso) {
    return null
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return new Intl.DateTimeFormat(BCP47[locale] ?? locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatSlot(
  start: string | null,
  end: string | null,
  locale: string,
): string {
  const startLabel = formatWhen(start, locale)
  if (!startLabel) {
    return ''
  }
  if (!end) {
    return startLabel
  }
  const endDate = new Date(end)
  if (Number.isNaN(endDate.getTime())) {
    return startLabel
  }
  const endTime = new Intl.DateTimeFormat(BCP47[locale] ?? locale, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(endDate)
  return `${startLabel} – ${endTime}`
}

function cadenceLabel(cadence: unknown, messages: Messages): string | null {
  if (!isRecord(cadence)) {
    return null
  }
  if (cadence.kind === 'daily') {
    return messages.habits.daily
  }
  if (cadence.kind === 'weekdays') {
    return messages.habits.weekdays
  }
  if (cadence.kind === 'times_per_week' && typeof cadence.count === 'number') {
    return `${cadence.count} ${messages.habits.timesPerWeekUnit}`
  }
  return null
}

function SendIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  )
}

function MicIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3z" />
      <path d="M19 10a7 7 0 0 1-14 0M12 19v3" />
    </svg>
  )
}

function ImageIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.6" />
      <path d="M21 15l-5-5L5 21" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  )
}

function FlameIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2c1 3 3 4 3 7a3 3 0 0 1-6 0c0-1 .3-1.7.8-2.6C9 8 7.5 9.6 7.5 12.5A4.5 4.5 0 0 0 12 22a6 6 0 0 0 6-6c0-4.5-3.5-6.5-6-14z" />
    </svg>
  )
}

function ListIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    </svg>
  )
}

function ClockIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  )
}
