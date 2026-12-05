import { createDailyBoardHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { dailyBoardKey } from '@lifedeck/client'
export const {
  useDailyBoard,
  useCreateTask,
  useUpdateTask,
  useDeleteDailyTask,
  useBringTaskToToday,
  useReorderDailyTasks,
} = createDailyBoardHooks(hookDeps)
