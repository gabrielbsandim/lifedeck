import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { VideoConnectionView } from '@lifedeck/application'
import type { VideoProviderName } from '@lifedeck/domain'
import { apiRequest } from '@/lib/api/client'

export const videoConnectionsKey = ['booking', 'video'] as const

export function videoConnectPath(provider: VideoProviderName): string {
  return `/api/v1/booking/video/${provider}/connect`
}

export function useVideoConnections(enabled = true) {
  return useQuery({
    queryKey: videoConnectionsKey,
    queryFn: () => apiRequest<VideoConnectionView[]>('/api/v1/booking/video'),
    enabled,
  })
}

export function useDisconnectVideo() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (provider: VideoProviderName) =>
      apiRequest<{ disconnected: boolean }>(
        `/api/v1/booking/video/${provider}`,
        { method: 'DELETE' },
      ),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: videoConnectionsKey })
    },
  })
}
