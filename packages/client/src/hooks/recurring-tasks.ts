import type {
  CreateRecurringTaskInput,
  RecurringTaskView,
  UpdateRecurringTaskInput,
} from '@lifedeck/application'
import type { HookDeps } from '@/hooks/deps'

export const recurringTasksKey = ['recurring-tasks'] as const

export function createRecurringTasksHooks({
  request,
  requestPage,
  useMutation,
  useInfiniteQuery,
  useQueryClient,
}: HookDeps) {
  function useRecurringTasks() {
    return useInfiniteQuery({
      queryKey: recurringTasksKey,
      queryFn: ({ pageParam }) =>
        requestPage<RecurringTaskView>(
          `/api/v1/recurring-tasks${
            pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''
          }`,
        ),
      initialPageParam: null as string | null,
      getNextPageParam: page => page.nextCursor,
    })
  }

  function useCreateRecurringTask() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (input: CreateRecurringTaskInput) =>
        request<RecurringTaskView>('/api/v1/recurring-tasks', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: recurringTasksKey })
      },
    })
  }

  function useUpdateRecurringTask() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: ({
        id,
        input,
      }: {
        id: string
        input: UpdateRecurringTaskInput
      }) =>
        request<RecurringTaskView>(`/api/v1/recurring-tasks/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: recurringTasksKey })
      },
    })
  }

  function useDeleteRecurringTask() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (id: string) =>
        request<{ deleted: boolean }>(`/api/v1/recurring-tasks/${id}`, {
          method: 'DELETE',
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: recurringTasksKey })
      },
    })
  }

  return {
    useRecurringTasks,
    useCreateRecurringTask,
    useUpdateRecurringTask,
    useDeleteRecurringTask,
  }
}
