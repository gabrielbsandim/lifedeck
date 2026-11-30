import type { VideoConnection } from '@lifedeck/domain'
import type { Clock } from '@/ports/clock'
import type { VideoConnectionRepository } from '@/ports/video-connection-repository'
import type { VideoMeetingProvider } from '@/ports/video-meeting-provider'

type Dependencies = {
  videoConnections: Pick<VideoConnectionRepository, 'save'>
  clock: Clock
}

export function makeFreshVideoToken({ videoConnections, clock }: Dependencies) {
  return async function freshVideoToken(
    connection: VideoConnection,
    provider: VideoMeetingProvider,
  ): Promise<string> {
    if (!connection.needsRefresh(clock.now())) {
      return connection.accessToken
    }
    const tokens = await provider.refreshTokens(connection.refreshToken)
    connection.replaceTokens(tokens, clock.now())
    await videoConnections.save(connection)
    return connection.accessToken
  }
}

export type FreshVideoToken = ReturnType<typeof makeFreshVideoToken>
