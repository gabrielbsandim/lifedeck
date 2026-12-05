import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest, apiRequestWithProgress } from '@/lib/api/client'
import { userListsKey } from '@/lib/api/use-lists'
import { habitsKey } from '@/lib/api/use-habits'
import { INLINE_ERROR } from '@/lib/api/mutation-feedback'

// A card-worthy action the assistant took, mirrored from the application layer's
// AgentAction. `input` holds the arguments the model passed (a task title, an
// event time) and `result` the tool's return value (the day's tasks, a weather
// lookup); the chat maps each by `tool` name.
export type AssistantAction = {
  tool: string
  input: unknown
  result: unknown
}

export type AssistantReply = {
  text: string
  actions: AssistantAction[]
}

// A tool the assistant started in the turn still running.
export type AssistantStep = { tool: string }

// Tools whose action changes data another screen shows, so a successful turn
// refreshes those queries. Keyed by tool name; a tool absent here needs no
// refresh (weather, find-time are read-only).
const REFRESH_KEYS: Record<string, readonly (readonly unknown[])[]> = {
  addTask: [['daily-board']],
  moveTaskToToday: [['daily-board']],
  createList: [userListsKey],
  addHabit: [habitsKey],
  addEvent: [['calendar-events'], ['daily-board']],
}

// One outbound turn: text, a photo, or a voice note (never more than one). Text
// goes as JSON; media goes as multipart so the raw bytes reach the same agent.
export type AssistantSendInput = {
  text?: string
  image?: Blob
  audio?: Blob
  locale?: string
}

function sendMessage(
  input: AssistantSendInput,
  onStep: (step: AssistantStep) => void,
): Promise<AssistantReply> {
  if (input.image || input.audio) {
    const form = new FormData()
    if (input.locale) {
      form.append('locale', input.locale)
    }
    if (input.text) {
      form.append('text', input.text)
    }
    if (input.image) {
      form.append('image', input.image, 'photo')
    }
    if (input.audio) {
      form.append('audio', input.audio, 'note')
    }
    return apiRequestWithProgress<AssistantReply, AssistantStep>(
      '/api/v1/assistant/chat',
      { method: 'POST', body: form },
      onStep,
    )
  }
  return apiRequestWithProgress<AssistantReply, AssistantStep>(
    '/api/v1/assistant/chat',
    {
      method: 'POST',
      body: JSON.stringify({ text: input.text, locale: input.locale }),
    },
    onStep,
  )
}

export function useSendAssistantMessage() {
  const queryClient = useQueryClient()
  const [step, setStep] = useState<AssistantStep | null>(null)
  const mutation = useMutation({
    meta: INLINE_ERROR,
    mutationFn: (input: AssistantSendInput) => sendMessage(input, setStep),
    onSettled: () => setStep(null),
    onSuccess: reply => {
      // Refresh only the screens the assistant's actions actually touched, so a
      // task it added shows up on Today without a manual reload.
      const seen = new Set<string>()
      for (const action of reply.actions) {
        for (const key of REFRESH_KEYS[action.tool] ?? []) {
          const marker = JSON.stringify(key)
          if (seen.has(marker)) {
            continue
          }
          seen.add(marker)
          void queryClient.invalidateQueries({ queryKey: key })
        }
      }
    },
  })
  return { ...mutation, step }
}

export type AssistantHistoryMessage = {
  role: 'user' | 'assistant'
  text: string
}

export const assistantHistoryKey = ['assistant-history'] as const

export function useAssistantHistory() {
  return useQuery({
    queryKey: assistantHistoryKey,
    queryFn: () =>
      apiRequest<AssistantHistoryMessage[]>('/api/v1/assistant/chat'),
    refetchOnWindowFocus: false,
  })
}

export function useClearAssistantHistory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiRequest<{ cleared: boolean }>('/api/v1/assistant/chat', {
        method: 'DELETE',
      }),
    onSuccess: () => {
      queryClient.setQueryData(assistantHistoryKey, [])
    },
  })
}
