import type {
  CreateShareLinkInput,
  InviteToListInput,
  MemberView,
  ShareLinkView,
} from '@lifedeck/application'
import type { HookDeps } from '@/hooks/deps'

export const shareLinksKey = (listId: string) =>
  ['share-links', listId] as const

export const membersKey = (listId: string) => ['members', listId] as const

export function createShareHooks({
  request,
  useQuery,
  useMutation,
  useQueryClient,
}: HookDeps) {
  function useShareLinks(listId: string, enabled = true) {
    return useQuery({
      queryKey: shareLinksKey(listId),
      queryFn: () => request<ShareLinkView[]>(`/api/v1/lists/${listId}/share`),
      enabled: enabled && listId !== '',
    })
  }

  function useCreateShareLink(listId: string) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (input: CreateShareLinkInput) =>
        request<ShareLinkView>(`/api/v1/lists/${listId}/share`, {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: shareLinksKey(listId) })
      },
    })
  }

  function useInviteToList(listId: string) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (input: InviteToListInput) =>
        request<ShareLinkView>(`/api/v1/lists/${listId}/invite`, {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: shareLinksKey(listId) })
      },
    })
  }

  function useRevokeShareLink(listId: string) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (linkId: string) =>
        request<{ revoked: boolean }>(
          `/api/v1/lists/${listId}/share/${linkId}`,
          { method: 'DELETE' },
        ),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: shareLinksKey(listId) })
      },
    })
  }

  function useMembers(listId: string, enabled = true) {
    return useQuery({
      queryKey: membersKey(listId),
      queryFn: () => request<MemberView[]>(`/api/v1/lists/${listId}/members`),
      enabled,
    })
  }

  function useRemoveMember(listId: string) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (userId: string) =>
        request<{ removed: boolean }>(
          `/api/v1/lists/${listId}/members/${userId}`,
          { method: 'DELETE' },
        ),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: membersKey(listId) })
      },
    })
  }

  return {
    useShareLinks,
    useCreateShareLink,
    useInviteToList,
    useRevokeShareLink,
    useMembers,
    useRemoveMember,
  }
}
