import type { EntityId } from '@lifedeck/domain'
import type { CalendarConnectionRepository } from '@/ports/calendar-connection-repository'
import type { CalendarProviderRegistry } from '@/ports/calendar-provider'
import type { Logger } from '@/ports/logger'
import type { VideoConnectionRepository } from '@/ports/video-connection-repository'
import type { VideoMeetingProviderRegistry } from '@/ports/video-meeting-provider'

type Dependencies = {
  calendarConnections: Pick<CalendarConnectionRepository, 'listByOwner'>
  calendarProviders: CalendarProviderRegistry
  videoConnections: Pick<VideoConnectionRepository, 'listByOwner'>
  videoProviders: VideoMeetingProviderRegistry
  logger: Logger
}

type Revocation = { provider: string; run: () => Promise<void> | undefined }

// Deleting our copy of a token does not end the grant: the provider would keep
// honouring it. This never throws, because a grant left behind costs the user
// nothing and a provider outage must not keep an account from being deleted.
export function makeRevokeProviderGrants({
  calendarConnections,
  calendarProviders,
  videoConnections,
  videoProviders,
  logger,
}: Dependencies) {
  return async function revokeProviderGrants(userId: EntityId): Promise<void> {
    const [calendars, videos] = await Promise.all([
      calendarConnections.listByOwner(userId),
      videoConnections.listByOwner(userId),
    ])
    const revocations: Revocation[] = [
      ...calendars.map(connection => ({
        provider: connection.provider,
        run: () =>
          calendarProviders
            .get(connection.provider)
            .revokeGrant?.(connection.refreshToken ?? connection.accessToken),
      })),
      ...videos.map(connection => ({
        provider: connection.provider,
        run: () =>
          videoProviders
            .get(connection.provider)
            ?.revokeGrant?.(connection.refreshToken),
      })),
    ]
    await Promise.all(
      revocations.map(async ({ provider, run }) => {
        try {
          await run()
        } catch (error) {
          logger.warn('provider grant not revoked', {
            provider,
            error: String(error),
          })
        }
      }),
    )
  }
}

export type RevokeProviderGrants = ReturnType<typeof makeRevokeProviderGrants>
