import type { NotificationListView } from '@lifedeck/application'
import type { HookDeps } from '@/hooks/deps'

export const notificationsKey = ['notifications'] as const

export function createNotificationsHooks({
  request,
  useQuery,
  useMutation,
  useQueryClient,
}: HookDeps) {
  function useNotifications() {
    return useQuery({
      queryKey: notificationsKey,
      queryFn: () => request<NotificationListView>('/api/v1/notifications'),
      refetchInterval: 20_000,
    })
  }

  function useMarkAllNotificationsRead() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: () =>
        request<{ read: boolean }>('/api/v1/notifications/read', {
          method: 'POST',
        }),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: notificationsKey })
      },
    })
  }

  function useMarkNotificationRead() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (id: string) =>
        request<{ read: boolean }>(`/api/v1/notifications/${id}/read`, {
          method: 'POST',
        }),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: notificationsKey })
      },
    })
  }

  return {
    useNotifications,
    useMarkAllNotificationsRead,
    useMarkNotificationRead,
  }
}
