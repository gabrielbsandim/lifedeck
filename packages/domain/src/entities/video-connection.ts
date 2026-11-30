import { guard } from '@/shared/guard'
import type { EntityId } from '@/shared/id'
import type { VideoProviderName } from '@/value-objects/video-provider'

export type VideoConnectionProps = {
  id: EntityId
  ownerId: EntityId
  provider: VideoProviderName
  // The provider's own id for the account, which is all a Zoom uninstall
  // notice carries to find the connection it revokes.
  externalAccountId: string
  accountEmail: string | null
  accessToken: string
  refreshToken: string
  tokenExpiresAt: Date
  createdAt: Date
  updatedAt: Date
}

export class VideoConnection {
  private constructor(private props: VideoConnectionProps) {}

  static create(input: {
    id: EntityId
    ownerId: EntityId
    provider: VideoProviderName
    externalAccountId: string
    accountEmail: string | null
    accessToken: string
    refreshToken: string
    tokenExpiresAt: Date
    now: Date
  }): VideoConnection {
    return new VideoConnection({
      id: input.id,
      ownerId: input.ownerId,
      provider: input.provider,
      externalAccountId: guard.notEmpty(input.externalAccountId, 'Account id'),
      accountEmail: input.accountEmail,
      accessToken: guard.notEmpty(input.accessToken, 'Access token'),
      refreshToken: guard.notEmpty(input.refreshToken, 'Refresh token'),
      tokenExpiresAt: input.tokenExpiresAt,
      createdAt: input.now,
      updatedAt: input.now,
    })
  }

  static restore(props: VideoConnectionProps): VideoConnection {
    return new VideoConnection({ ...props })
  }

  get id(): EntityId {
    return this.props.id
  }

  get ownerId(): EntityId {
    return this.props.ownerId
  }

  get provider(): VideoProviderName {
    return this.props.provider
  }

  get externalAccountId(): string {
    return this.props.externalAccountId
  }

  get accountEmail(): string | null {
    return this.props.accountEmail
  }

  get accessToken(): string {
    return this.props.accessToken
  }

  get refreshToken(): string {
    return this.props.refreshToken
  }

  isOwnedBy(userId: EntityId): boolean {
    return this.props.ownerId === userId
  }

  needsRefresh(now: Date, skewMs = 60_000): boolean {
    return this.props.tokenExpiresAt.getTime() - skewMs <= now.getTime()
  }

  // Zoom and Microsoft both rotate the refresh token on every use, so the old
  // one is dead once this runs and the new one must be kept.
  replaceTokens(
    tokens: {
      accessToken: string
      refreshToken: string
      expiresAt: Date
      accountEmail?: string | null
    },
    now: Date,
  ): void {
    this.props.accessToken = guard.notEmpty(tokens.accessToken, 'Access token')
    this.props.refreshToken = guard.notEmpty(
      tokens.refreshToken,
      'Refresh token',
    )
    this.props.tokenExpiresAt = tokens.expiresAt
    this.props.accountEmail = tokens.accountEmail ?? this.props.accountEmail
    this.props.updatedAt = now
  }

  toJSON(): VideoConnectionProps {
    return { ...this.props }
  }
}
