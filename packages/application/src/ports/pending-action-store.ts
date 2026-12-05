export type PendingAction = {
  userId: string
  // Which action is waiting: the tool plus the fields that identify its target.
  key: string
  // The turn that asked. A confirmation only counts from a later turn.
  turnId: string
  expiresAt: Date
}

// Destructive assistant actions wait here between the turn that proposed them
// and the turn in which the user agreed.
export interface PendingActionStore {
  find(userId: string, key: string): Promise<PendingAction | null>
  save(action: PendingAction): Promise<void>
  delete(userId: string, key: string): Promise<void>
}
