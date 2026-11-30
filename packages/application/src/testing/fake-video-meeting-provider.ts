import type { VideoProviderName } from '@lifedeck/domain'
import type {
  VideoAccountTokens,
  VideoMeeting,
  VideoMeetingInput,
  VideoMeetingProvider,
  VideoMeetingProviderRegistry,
  VideoTokens,
} from '@/ports/video-meeting-provider'

export class FakeVideoMeetingProvider implements VideoMeetingProvider {
  readonly created: { accessToken: string; input: VideoMeetingInput }[] = []
  readonly updated: { externalId: string; input: VideoMeetingInput }[] = []
  readonly deleted: string[] = []
  readonly refreshed: string[] = []
  account: VideoAccountTokens = {
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    accountEmail: 'host@example.com',
    externalAccountId: 'account-1',
  }
  failWith: Error | null = null
  private sequence = 0

  constructor(readonly provider: VideoProviderName = 'zoom') {}

  authUrl(state: string): string {
    return `https://${this.provider}.test/authorize?state=${state}`
  }

  async exchangeCode(code: string): Promise<VideoAccountTokens> {
    this.throwIfFailing()
    return { ...this.account, accessToken: `access-${code}` }
  }

  async refreshTokens(refreshToken: string): Promise<VideoTokens> {
    this.throwIfFailing()
    this.refreshed.push(refreshToken)
    return {
      accessToken: `${refreshToken}-access`,
      refreshToken: `${refreshToken}-next`,
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
      accountEmail: null,
    }
  }

  async createMeeting(
    accessToken: string,
    input: VideoMeetingInput,
  ): Promise<VideoMeeting> {
    this.throwIfFailing()
    this.created.push({ accessToken, input })
    this.sequence += 1
    return {
      externalId: `meeting-${this.sequence}`,
      joinUrl: `https://${this.provider}.test/j/${this.sequence}`,
    }
  }

  async updateMeeting(
    _accessToken: string,
    externalId: string,
    input: VideoMeetingInput,
  ): Promise<void> {
    this.throwIfFailing()
    this.updated.push({ externalId, input })
  }

  async deleteMeeting(_accessToken: string, externalId: string): Promise<void> {
    this.throwIfFailing()
    this.deleted.push(externalId)
  }

  private throwIfFailing(): void {
    if (this.failWith) {
      throw this.failWith
    }
  }
}

export function fakeVideoRegistry(
  ...providers: FakeVideoMeetingProvider[]
): VideoMeetingProviderRegistry {
  return {
    get: name => providers.find(provider => provider.provider === name) ?? null,
  }
}
