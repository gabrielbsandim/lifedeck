import type {
  CreateHabitInput,
  HabitView,
  LogHabitInput,
  UpdateHabitInput,
} from '@lifedeck/application'
import type { HookDeps } from '@/hooks/deps'

export const habitsKey = ['habits'] as const

export function createHabitsHooks({
  request,
  useQuery,
  useMutation,
  useQueryClient,
}: HookDeps) {
  function useHabits() {
    return useQuery({
      queryKey: habitsKey,
      queryFn: () => request<HabitView[]>('/api/v1/habits'),
    })
  }

  function useCreateHabit() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (input: CreateHabitInput) =>
        request<HabitView>('/api/v1/habits', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: habitsKey })
      },
    })
  }

  function useUpdateHabit() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: ({ id, input }: { id: string; input: UpdateHabitInput }) =>
        request<HabitView>(`/api/v1/habits/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: habitsKey })
      },
    })
  }

  function useDeleteHabit() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (id: string) =>
        request<{ deleted: boolean }>(`/api/v1/habits/${id}`, {
          method: 'DELETE',
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: habitsKey })
      },
    })
  }

  function useLogHabit() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: ({ id, input }: { id: string; input?: LogHabitInput }) =>
        request<HabitView>(`/api/v1/habits/${id}/logs`, {
          method: 'POST',
          body: JSON.stringify(input ?? {}),
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: habitsKey })
      },
    })
  }

  return {
    useHabits,
    useCreateHabit,
    useUpdateHabit,
    useDeleteHabit,
    useLogHabit,
  }
}
