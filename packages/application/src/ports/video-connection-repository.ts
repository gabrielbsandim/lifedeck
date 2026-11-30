import type {
  EntityId,
  VideoConnection,
  VideoProviderName,
} from '@lifedeck/domain'

export interface VideoConnectionRepository {
  save(connection: VideoConnection): Promise<void>
  findByOwner(
    ownerId: EntityId,
    provider: VideoProviderName,
  ): Promise<VideoConnection | null>
  findByExternalAccount(
    provider: VideoProviderName,
    externalAccountId: string,
  ): Promise<VideoConnection | null>
  listByOwner(ownerId: EntityId): Promise<VideoConnection[]>
  delete(id: EntityId): Promise<void>
}
