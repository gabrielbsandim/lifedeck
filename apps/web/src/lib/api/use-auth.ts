'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { UserView } from '@lifedeck/application'
import { apiRequest } from '@/lib/api/client'
import { sessionKey } from '@/lib/api/use-session'
import { INLINE_ERROR } from '@/lib/api/mutation-feedback'

export function useRegister() {
  const queryClient = useQueryClient()
  return useMutation({
    meta: INLINE_ERROR,
    mutationFn: (input: { email: string; password: string }) =>
      apiRequest<UserView>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: user => queryClient.setQueryData(sessionKey, user),
  })
}

export function useVerifyEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    meta: INLINE_ERROR,
    mutationFn: (input: { code: string }) =>
      apiRequest<UserView>('/api/v1/auth/verify', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: user => queryClient.setQueryData(sessionKey, user),
  })
}

export function useResendCode() {
  return useMutation({
    mutationFn: () =>
      apiRequest<UserView>('/api/v1/auth/resend-code', { method: 'POST' }),
  })
}

export function useRequestPasswordReset() {
  return useMutation({
    meta: INLINE_ERROR,
    mutationFn: (input: { email: string }) =>
      apiRequest<{ sent: boolean }>('/api/v1/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
  })
}

export function useResetPassword() {
  const queryClient = useQueryClient()
  return useMutation({
    meta: INLINE_ERROR,
    mutationFn: (input: { email: string; code: string; newPassword: string }) =>
      apiRequest<UserView>('/api/v1/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: user => {
      queryClient.setQueryData(sessionKey, user)
      void queryClient.invalidateQueries()
    },
  })
}

export function useSignIn() {
  const queryClient = useQueryClient()
  return useMutation({
    meta: INLINE_ERROR,
    mutationFn: (input: { email: string; password: string }) =>
      apiRequest<UserView>('/api/v1/auth/sign-in', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: user => {
      queryClient.setQueryData(sessionKey, user)
      void queryClient.invalidateQueries()
    },
  })
}
