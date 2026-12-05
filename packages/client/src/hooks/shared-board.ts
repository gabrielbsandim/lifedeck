import type {
  CreateTaskInput,
  MemberView,
  SharedBoardView,
  TaskView,
  UpdateTaskInput,
} from '@lifedeck/application'
import { userListsKey } from '@/hooks/lists'
import type { HookDeps } from '@/hooks/deps'

export const sharedBoardKey = (token: string) =>
  ['shared-board', token] as const

export function createSharedBoardHooks({
  request,
  useQuery,
  useMutation,
  useQueryClient,
}: HookDeps) {
  function useSharedBoard(token: string) {
    return useQuery({
      queryKey: sharedBoardKey(token),
      queryFn: () =>
        request<SharedBoardView>(`/api/v1/shared/${encodeURIComponent(token)}`),
      retry: false,
      refetchInterval: 10_000,
    })
  }

  function useJoinSharedList(token: string) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: () =>
        request<MemberView>(
          `/api/v1/shared/${encodeURIComponent(token)}/join`,
          { method: 'POST' },
        ),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: sharedBoardKey(token) })
        queryClient.invalidateQueries({ queryKey: userListsKey })
      },
    })
  }

  function useSharedCreateTask(token: string) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (input: CreateTaskInput) =>
        request<TaskView>('/api/v1/tasks', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: sharedBoardKey(token) })
      },
    })
  }

  function useSharedUpdateTask(token: string) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: ({ id, input }: { id: string; input: UpdateTaskInput }) =>
        request<TaskView>(`/api/v1/tasks/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: sharedBoardKey(token) })
      },
    })
  }

  return {
    useSharedBoard,
    useJoinSharedList,
    useSharedCreateTask,
    useSharedUpdateTask,
  }
}
