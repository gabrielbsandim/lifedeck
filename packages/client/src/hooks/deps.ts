import type {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type { ApiClient } from '@/create-client'

// The query hooks are passed in, never imported: Metro resolves a package's
// imports from that package's own node_modules, and a second React breaks hooks.
export type HookDeps = {
  request: ApiClient['request']
  requestPage: ApiClient['requestPage']
  useQuery: typeof useQuery
  useMutation: typeof useMutation
  useInfiniteQuery: typeof useInfiniteQuery
  useQueryClient: typeof useQueryClient
}

// For a screen that already renders its own error next to the form, so the
// global toast does not say the same thing twice.
export const INLINE_ERROR = { inlineError: true } as const

export function keepPrevious<T>(previous: T | undefined): T | undefined {
  return previous
}
