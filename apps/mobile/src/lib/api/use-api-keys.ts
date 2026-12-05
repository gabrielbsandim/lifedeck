import { createApiKeysHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { apiKeysKey } from '@lifedeck/client'
export const { useApiKeys, useCreateApiKey, useRevokeApiKey } =
  createApiKeysHooks(hookDeps)
