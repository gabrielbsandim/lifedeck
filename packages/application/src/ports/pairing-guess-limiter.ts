// A pairing code is six digits and, in the same-device flow, binds whichever
// number sends it. Without a cap on wrong codes per sender, a stranger could
// guess their way into someone else's assistant.
export interface PairingGuessLimiter {
  isBlocked(address: string): Promise<boolean>
  recordMiss(address: string): Promise<void>
}
