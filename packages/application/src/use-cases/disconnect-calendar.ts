import { asEntityId, type CalendarConnection } from '@lifedeck/domain'
import { NotFoundError } from '@/errors/use-case-error'
import type { Clock } from '@/ports/clock'
import type { CalendarConnectionRepository } from '@/ports/calendar-connection-repository'
import type { CalendarEventRepository } from '@/ports/calendar-event-repository'
import type { CalendarProviderRegistry } from '@/ports/calendar-provider'
import type { Logger } from '@/ports/logger'
import type { UnitOfWork } from '@/ports/unit-of-work'

type Dependencies = {
  calendarConnections: CalendarConnectionRepository
  calendarEvents: CalendarEventRepository
  calendarProviders: CalendarProviderRegistry
  logger: Logger
  clock: Clock
  unitOfWork: UnitOfWork
}

export function makeDisconnectCalendar({
  calendarConnections,
  calendarEvents,
  calendarProviders,
  logger,
  clock,
  unitOfWork,
}: Dependencies) {
  // A provider ends the grant for the whole account, not for one token, so the
  // grant stays while another connection, of anyone, is on the same account.
  async function accountStillConnected(
    connection: CalendarConnection,
  ): Promise<boolean> {
    if (!connection.accountEmail) {
      return true
    }
    const remaining = await calendarConnections.listAll()
    return remaining.some(
      other =>
        other.provider === connection.provider &&
        other.accountEmail === connection.accountEmail,
    )
  }

  async function revokeGrant(connection: CalendarConnection): Promise<void> {
    try {
      if (await accountStillConnected(connection)) {
        return
      }
      await calendarProviders
        .get(connection.provider)
        .revokeGrant?.(connection.refreshToken ?? connection.accessToken)
    } catch (error) {
      logger.warn('provider grant not revoked', {
        provider: connection.provider,
        error: String(error),
      })
    }
  }

  return async function disconnectCalendar(
    ownerId: string,
    connectionId: string,
  ): Promise<void> {
    const owner = asEntityId(ownerId)
    const connection = await calendarConnections.findById(
      asEntityId(connectionId),
    )
    if (!connection || !connection.isOwnedBy(owner)) {
      throw new NotFoundError('Calendar connection')
    }

    await unitOfWork.run(async () => {
      // Drop the events that came from this calendar so they do not linger as
      // orphans pointing at a connection that no longer exists.
      await calendarEvents.deleteByConnection(owner, connection.id)
      await calendarConnections.delete(connection.id)
      if (!connection.isDefault) {
        return
      }
      // Promote another connection so locally created events still have
      // somewhere to sync.
      const [next] = await calendarConnections.listByOwner(owner)
      if (!next) {
        return
      }
      next.markDefault(true, clock.now())
      await calendarConnections.save(next)
    })
    await revokeGrant(connection)
  }
}
