import { createRecurringTasksHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { recurringTasksKey } from '@lifedeck/client'
export const {
  useRecurringTasks,
  useCreateRecurringTask,
  useUpdateRecurringTask,
  useDeleteRecurringTask,
} = createRecurringTasksHooks(hookDeps)
