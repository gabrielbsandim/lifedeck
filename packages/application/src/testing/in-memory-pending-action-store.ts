import type {
  PendingAction,
  PendingActionStore,
} from '@/ports/pending-action-store'

export class InMemoryPendingActionStore implements PendingActionStore {
  private readonly actions = new Map<string, PendingAction>()

  private slot(userId: string, key: string): string {
    return `${userId}\n${key}`
  }

  async find(userId: string, key: string): Promise<PendingAction | null> {
    return this.actions.get(this.slot(userId, key)) ?? null
  }

  async save(action: PendingAction): Promise<void> {
    this.actions.set(this.slot(action.userId, action.key), action)
  }

  async delete(userId: string, key: string): Promise<void> {
    this.actions.delete(this.slot(userId, key))
  }
}
