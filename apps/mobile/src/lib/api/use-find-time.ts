import { createFindTimeHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export const { useFindTime } = createFindTimeHooks(hookDeps)
