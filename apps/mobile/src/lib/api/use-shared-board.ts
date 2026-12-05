import { createSharedBoardHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { sharedBoardKey } from '@lifedeck/client'
export const {
  useSharedBoard,
  useJoinSharedList,
  useSharedCreateTask,
  useSharedUpdateTask,
} = createSharedBoardHooks(hookDeps)
