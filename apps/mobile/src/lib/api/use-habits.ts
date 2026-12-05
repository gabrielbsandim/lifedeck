import { createHabitsHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { habitsKey } from '@lifedeck/client'
export const {
  useHabits,
  useCreateHabit,
  useUpdateHabit,
  useDeleteHabit,
  useLogHabit,
} = createHabitsHooks(hookDeps)
