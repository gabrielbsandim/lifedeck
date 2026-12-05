import { ListMember, asEntityId, type MemberRole } from '@lifedeck/domain'
import { ID } from '@/testing/fakes'

const MEMBERSHIP_ID = asEntityId('e5acf628-9fa1-4abc-8d34-5e6f708192a3')

export function otherUserAs(role: MemberRole, addedAt: Date): ListMember {
  return ListMember.create({
    id: MEMBERSHIP_ID,
    listId: ID.list,
    userId: ID.otherUser,
    role,
    addedAt,
  })
}
