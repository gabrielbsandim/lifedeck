import { createShareHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { shareLinksKey, membersKey } from '@lifedeck/client'
export const {
  useShareLinks,
  useCreateShareLink,
  useInviteToList,
  useRevokeShareLink,
  useMembers,
  useRemoveMember,
} = createShareHooks(hookDeps)
