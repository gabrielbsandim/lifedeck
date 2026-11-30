// The host half of apps/web/src/lib/api/use-booking.ts that the phone needs:
// reading the setup and the bookings, answering one, and booking a client once
// or weekly. Editing the page, services and hours stays on the web. Keep the
// shared parts in sync.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  BookingClientView,
  BookingReasonInput,
  BookingScope,
  BookingServiceInput,
  BookingServiceView,
  BookingSeriesResult,
  BookingSetupView,
  BookingTrialView,
  BookingView,
  CreateBookingForClientInput,
  CreateBookingSeriesInput,
  PreviewBookingSeriesInput,
  SeriesPreviewView,
} from '@lifedeck/application'
import { apiRequest } from '@/lib/api/client'
import { sessionKey } from '@/lib/api/use-session'

const BASE = '/api/v1/booking'

export const bookingKey = ['booking'] as const
export const bookingSetupKey = [...bookingKey, 'setup'] as const
export const bookingListKey = [...bookingKey, 'bookings'] as const
export const bookingTrialKey = [...bookingKey, 'trial'] as const
export const bookingClientsKey = [...bookingKey, 'clients'] as const

export type BookingListQuery = {
  from: string
  to: string
}

export type BookingAction =
  | { kind: 'confirm'; scope?: BookingScope }
  | { kind: 'decline'; reason?: string | null; scope?: BookingScope }
  | { kind: 'cancel'; reason?: string | null; scope?: BookingScope }
  | { kind: 'outcome'; outcome: 'completed' | 'no_show' }

function actionBody(action: BookingAction): unknown {
  switch (action.kind) {
    case 'confirm':
      return { scope: action.scope }
    case 'decline':
    case 'cancel':
      return {
        reason: action.reason ?? null,
        scope: action.scope,
      } satisfies BookingReasonInput
    case 'outcome':
      return { outcome: action.outcome }
  }
}

export function useBookingSetup(enabled = true) {
  return useQuery({
    queryKey: bookingSetupKey,
    queryFn: () => apiRequest<BookingSetupView>(`${BASE}/setup`),
    enabled,
  })
}

export function useBookingTrial(enabled = true) {
  return useQuery({
    queryKey: bookingTrialKey,
    queryFn: () => apiRequest<BookingTrialView>(`${BASE}/trial`),
    enabled,
  })
}

export function useStartBookingTrial() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiRequest<BookingTrialView>(`${BASE}/trial`, {
        method: 'POST',
        body: '{}',
      }),
    onSuccess: async trial => {
      queryClient.setQueryData(bookingTrialKey, trial)
      await queryClient.invalidateQueries({ queryKey: sessionKey })
    },
  })
}

export function useBookings(query: BookingListQuery, enabled = true) {
  const params = new URLSearchParams({ from: query.from, to: query.to })
  return useQuery({
    queryKey: [...bookingListKey, query],
    queryFn: () => apiRequest<BookingView[]>(`${BASE}/bookings?${params}`),
    enabled,
  })
}

export function useBookingAction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: BookingAction }) =>
      apiRequest<BookingView>(`${BASE}/bookings/${id}/${action.kind}`, {
        method: 'POST',
        body: JSON.stringify(actionBody(action)),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bookingListKey })
    },
  })
}

function post(body: unknown): RequestInit {
  return { method: 'POST', body: JSON.stringify(body) }
}

function useInvalidateBookings() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: bookingListKey })
}

export function useBookingClients(enabled = true) {
  return useQuery({
    queryKey: bookingClientsKey,
    queryFn: () => apiRequest<BookingClientView[]>(`${BASE}/clients`),
    enabled,
  })
}

export function useCreateBookingForClient() {
  const invalidate = useInvalidateBookings()
  return useMutation({
    mutationFn: (input: CreateBookingForClientInput) =>
      apiRequest<BookingView>(`${BASE}/bookings`, post(input)),
    onSuccess: invalidate,
  })
}

export function usePreviewBookingSeries() {
  return useMutation({
    mutationFn: (input: PreviewBookingSeriesInput) =>
      apiRequest<SeriesPreviewView>(`${BASE}/series/preview`, post(input)),
  })
}

export function useCreateBookingSeries() {
  const invalidate = useInvalidateBookings()
  return useMutation({
    mutationFn: (input: CreateBookingSeriesInput) =>
      apiRequest<BookingSeriesResult>(`${BASE}/series`, post(input)),
    onSuccess: invalidate,
  })
}

export function useUpdateBookingService() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: BookingServiceInput }) =>
      apiRequest<BookingServiceView>(`${BASE}/services/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: bookingSetupKey }),
  })
}
