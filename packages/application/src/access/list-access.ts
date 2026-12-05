import { asEntityId, type List, type Task } from '@lifedeck/domain'
import type { MembershipRepository } from '@/ports/membership-repository'

export type ListAccess = {
  canRead: boolean
  canEdit: boolean
}

export async function resolveListAccess(
  list: List,
  requesterId: string | null,
  memberships: MembershipRepository,
): Promise<ListAccess> {
  if (requesterId !== null && list.isOwnedBy(asEntityId(requesterId))) {
    return { canRead: true, canEdit: true }
  }

  if (requesterId !== null) {
    const member = await memberships.findByListAndUser(
      list.id,
      asEntityId(requesterId),
    )
    if (member) {
      return { canRead: true, canEdit: member.isEditor }
    }
  }

  // `visibility: 'link'` grants nothing here. A link reader proves the token
  // on the shared board route, so a revoked link or a removed member is out.
  return { canRead: false, canEdit: false }
}

export function isHiddenTask(
  list: List,
  task: Task,
  requesterId: string | null,
): boolean {
  if (!task.isPrivate) {
    return false
  }
  return requesterId === null || !list.isOwnedBy(asEntityId(requesterId))
}
