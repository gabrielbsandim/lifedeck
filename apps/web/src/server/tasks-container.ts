import {
  makeBringTaskToToday,
  makeCreateList,
  makeCreateRecurringTask,
  makeCreateShareLink,
  makeCreateSubtask,
  makeCreateTask,
  makeDeleteList,
  makeDeleteRecurringTask,
  makeDeleteSubtask,
  makeDeleteTask,
  makeGetDailyBoard,
  makeGetList,
  makeGetSharedBoard,
  makeInviteToList,
  makeJoinListByToken,
  makeLeaveList,
  makeListListTasks,
  makeListMembers,
  makeListRecurringTasks,
  makeListShareLinks,
  makeListSubtasks,
  makeListUserLists,
  makeRemoveMember,
  makeRenameList,
  makeReorderSubtasks,
  makeReorderTasks,
  makeRevokeShareLink,
  makeUpdateRecurringTask,
  makeUpdateSubtask,
  makeUpdateTask,
  type Clock,
  type EmailSender,
  type IdGenerator,
  type ListRepository,
  type MembershipRepository,
  type RecurringTaskRepository,
  type ShareLinkRepository,
  type SubtaskRepository,
  type TaskRepository,
  type TokenGenerator,
  type UnitOfWork,
  type UserRepository,
  type makePublishNotification,
} from '@lifedeck/application'

export type TasksDependencies = {
  tasks: TaskRepository
  subtasks: SubtaskRepository
  lists: ListRepository
  memberships: MembershipRepository
  recurringTasks: RecurringTaskRepository
  shareLinks: ShareLinkRepository
  users: UserRepository
  emailSender: EmailSender
  publishNotification: ReturnType<typeof makePublishNotification>
  tokens: TokenGenerator
  ids: IdGenerator
  clock: Clock
  unitOfWork: UnitOfWork
}

export function buildTasks({
  tasks,
  subtasks,
  lists,
  memberships,
  recurringTasks,
  shareLinks,
  users,
  emailSender,
  publishNotification,
  tokens,
  ids,
  clock,
  unitOfWork,
}: TasksDependencies) {
  return {
    createTask: makeCreateTask({ tasks, lists, memberships, ids, clock }),
    updateTask: makeUpdateTask({
      tasks,
      lists,
      memberships,
      users,
      publishNotification,
      emailSender,
      ids,
      clock,
    }),
    deleteTask: makeDeleteTask({ tasks, lists, memberships }),
    listListTasks: makeListListTasks({ tasks, subtasks, lists, memberships }),
    reorderTasks: makeReorderTasks({ tasks, lists, memberships, unitOfWork }),
    createSubtask: makeCreateSubtask({
      subtasks,
      tasks,
      lists,
      memberships,
      ids,
      clock,
    }),
    listSubtasks: makeListSubtasks({ subtasks, tasks, lists, memberships }),
    updateSubtask: makeUpdateSubtask({
      subtasks,
      tasks,
      lists,
      memberships,
      clock,
    }),
    deleteSubtask: makeDeleteSubtask({ subtasks, tasks, lists, memberships }),
    reorderSubtasks: makeReorderSubtasks({
      subtasks,
      tasks,
      lists,
      memberships,
      unitOfWork,
    }),
    createList: makeCreateList({ lists, ids, clock }),
    renameList: makeRenameList({ lists, clock }),
    deleteList: makeDeleteList({ lists }),
    getList: makeGetList({ lists, memberships }),
    listUserLists: makeListUserLists({ lists, memberships }),
    getDailyBoard: makeGetDailyBoard({
      lists,
      tasks,
      subtasks,
      recurringTasks,
      users,
      ids,
      clock,
      unitOfWork,
    }),
    bringTaskToToday: makeBringTaskToToday({
      subtasks,
      lists,
      tasks,
      users,
      ids,
      clock,
      unitOfWork,
    }),
    createRecurringTask: makeCreateRecurringTask({
      recurringTasks,
      ids,
      clock,
    }),
    listRecurringTasks: makeListRecurringTasks({ recurringTasks }),
    updateRecurringTask: makeUpdateRecurringTask({ recurringTasks }),
    deleteRecurringTask: makeDeleteRecurringTask({ recurringTasks }),
    createShareLink: makeCreateShareLink({
      shareLinks,
      lists,
      tokens,
      ids,
      clock,
    }),
    inviteToList: makeInviteToList({
      shareLinks,
      lists,
      tokens,
      ids,
      clock,
      emailSender,
      unitOfWork,
    }),
    listShareLinks: makeListShareLinks({ shareLinks, lists }),
    revokeShareLink: makeRevokeShareLink({ shareLinks, lists }),
    getSharedBoard: makeGetSharedBoard({
      shareLinks,
      lists,
      tasks,
      subtasks,
      clock,
    }),
    joinListByToken: makeJoinListByToken({
      shareLinks,
      lists,
      memberships,
      users,
      ids,
      clock,
      unitOfWork,
    }),
    listMembers: makeListMembers({ lists, memberships, users }),
    removeMember: makeRemoveMember({ lists, memberships }),
    leaveList: makeLeaveList({ lists, memberships }),
  }
}

export type TasksContainer = ReturnType<typeof buildTasks>
