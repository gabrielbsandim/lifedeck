import { createPairingHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export {
  type PairingResult,
  type WhatsappChannelView,
  whatsappChannelKey,
} from '@lifedeck/client'
export const { useStartWhatsappPairing, useWhatsappChannel } =
  createPairingHooks(hookDeps)
