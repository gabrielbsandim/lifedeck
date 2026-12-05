import type {
  ApiKeyView,
  CreateApiKeyInput,
  CreatedApiKeyView,
} from '@lifedeck/application'
import type { HookDeps } from '@/hooks/deps'

export const apiKeysKey = ['api-keys'] as const

export function createApiKeysHooks({
  request,
  useQuery,
  useMutation,
  useQueryClient,
}: HookDeps) {
  function useApiKeys() {
    return useQuery({
      queryKey: apiKeysKey,
      queryFn: () => request<ApiKeyView[]>('/api/v1/api-keys'),
    })
  }

  function useCreateApiKey() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (input: CreateApiKeyInput) =>
        request<CreatedApiKeyView>('/api/v1/api-keys', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: apiKeysKey })
      },
    })
  }

  function useRevokeApiKey() {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (id: string) =>
        request<{ revoked: boolean }>(`/api/v1/api-keys/${id}`, {
          method: 'DELETE',
        }),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: apiKeysKey })
      },
    })
  }

  return { useApiKeys, useCreateApiKey, useRevokeApiKey }
}
