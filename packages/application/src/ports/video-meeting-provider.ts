import type { VideoProviderName } from '@lifedeck/domain'

export type VideoTokens = {
  accessToken: string
  refreshToken: string
  expiresAt: Date
  accountEmail: string | null
}

export type VideoAccountTokens = VideoTokens & {
  externalAccountId: string
}

export type VideoMeetingInput = {
  title: string
  startsAt: Date
  endsAt: Date
  timeZone: string
}

export type VideoMeeting = {
  externalId: string
  joinUrl: string
}

export interface VideoMeetingProvider {
  readonly provider: VideoProviderName
  authUrl(state: string): string
  exchangeCode(code: string): Promise<VideoAccountTokens>
  // Must hand back the new refresh token: Zoom and Microsoft rotate it.
  refreshTokens(refreshToken: string): Promise<VideoTokens>
  // Ends the grant at the provider. Omitted where the provider has no call
  // that revokes one app's grant (Microsoft).
  revokeGrant?(refreshToken: string): Promise<void>
  createMeeting(
    accessToken: string,
    input: VideoMeetingInput,
  ): Promise<VideoMeeting>
  updateMeeting(
    accessToken: string,
    externalId: string,
    input: VideoMeetingInput,
  ): Promise<void>
  // A meeting already gone on the provider side counts as deleted.
  deleteMeeting(accessToken: string, externalId: string): Promise<void>
}

// Null for a provider whose app credentials are not configured, so the UI can
// hide it and a booking falls back to no link instead of failing. The owner
// lets a provider still under review open to a few test accounts only.
export interface VideoMeetingProviderRegistry {
  get(
    provider: VideoProviderName,
    ownerId?: string,
  ): VideoMeetingProvider | null
}
