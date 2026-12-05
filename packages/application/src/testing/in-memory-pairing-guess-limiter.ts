import type { PairingGuessLimiter } from '@/ports/pairing-guess-limiter'

export const MAX_PAIRING_MISSES = 5

export class InMemoryPairingGuessLimiter implements PairingGuessLimiter {
  private readonly misses = new Map<string, number>()

  async isBlocked(address: string): Promise<boolean> {
    return (this.misses.get(address) ?? 0) >= MAX_PAIRING_MISSES
  }

  async recordMiss(address: string): Promise<void> {
    this.misses.set(address, (this.misses.get(address) ?? 0) + 1)
  }
}
