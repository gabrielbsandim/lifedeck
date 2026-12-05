import { createElement, type ReactNode } from 'react'
import {
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { vi } from 'vitest'
import { createApiClient } from '@/create-client'
import type { HookDeps } from '@/hooks/deps'

const client = createApiClient({ credentials: 'include' })

export const testDeps: HookDeps = {
  request: client.request,
  requestPage: client.requestPage,
  useQuery,
  useMutation,
  useInfiniteQuery,
  useQueryClient,
}

export function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
  return { Wrapper, queryClient }
}

export function mockFetchOnce(
  body: unknown,
  ok = true,
  status = ok ? 200 : 400,
) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok,
    status,
    json: async () => body,
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
