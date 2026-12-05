import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type { HookDeps } from '@lifedeck/client'
import { apiRequest, apiRequestPage } from '@/lib/api/client'

export const hookDeps: HookDeps = {
  request: apiRequest,
  requestPage: apiRequestPage,
  useQuery,
  useMutation,
  useInfiniteQuery,
  useQueryClient,
}
