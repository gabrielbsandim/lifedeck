import { createSubtasksHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { subtasksKey } from '@lifedeck/client'
export const {
  useSubtasks,
  useCreateSubtask,
  useUpdateSubtask,
  useDeleteSubtask,
  useReorderSubtasks,
} = createSubtasksHooks(hookDeps)
