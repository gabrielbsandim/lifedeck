import {
  makeListNotifications,
  makeMarkAllNotificationsRead,
  makeMarkNotificationRead,
  makePublishNotification,
  makeRegisterPushDevice,
  makeUnregisterPushDevice,
  type Clock,
  type IdGenerator,
  type Logger,
  type NotificationRepository,
  type PushDeviceRepository,
  type PushSender,
} from '@lifedeck/application'

export type NotificationsDependencies = {
  notifications: NotificationRepository
  pushDevices: PushDeviceRepository
  push: PushSender
  ids: IdGenerator
  clock: Clock
  logger: Logger
}

export function buildNotifications({
  notifications,
  pushDevices,
  push,
  ids,
  clock,
  logger,
}: NotificationsDependencies) {
  return {
    publishNotification: makePublishNotification({
      notifications,
      pushDevices,
      push,
      logger,
    }),
    listNotifications: makeListNotifications({ notifications }),
    registerPushDevice: makeRegisterPushDevice({ pushDevices, ids, clock }),
    unregisterPushDevice: makeUnregisterPushDevice({ pushDevices }),
    markNotificationRead: makeMarkNotificationRead({ notifications, clock }),
    markAllNotificationsRead: makeMarkAllNotificationsRead({
      notifications,
      clock,
    }),
  }
}

// publishNotification is wiring for the other contexts, not part of what the
// routes are handed.
export type NotificationsContainer = Omit<
  ReturnType<typeof buildNotifications>,
  'publishNotification'
>
