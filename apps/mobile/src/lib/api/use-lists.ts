import { createListsHooks } from '@lifedeck/client'
import { hookDeps } from '@/lib/api/hook-deps'

export { userListsKey, listKey, listTasksKey } from '@lifedeck/client'
export const {
  useUserLists,
  useCreateList,
  useRenameList,
  useDeleteList,
  useLeaveList,
  useReorderListTasks,
  useList,
  useListTasks,
  useListSummary,
  useCreateListTask,
  useUpdateListTask,
  useDeleteListTask,
} = createListsHooks(hookDeps)
