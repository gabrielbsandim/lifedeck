import type { ConversationTurn } from '@/ports/conversation-store'

export function storedUserTurn(
  content: string,
  kind: 'text' | 'audio' | 'image',
): ConversationTurn {
  if (kind !== 'image') {
    return { role: 'user', content }
  }
  return { role: 'user', content, source: 'picture' }
}
