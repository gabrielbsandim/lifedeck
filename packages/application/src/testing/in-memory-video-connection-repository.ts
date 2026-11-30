import type {
  EntityId,
  VideoConnection,
  VideoProviderName,
} from '@lifedeck/domain'
import type { VideoConnectionRepository } from '@/ports/video-connection-repository'

export class InMemoryVideoConnectionRepository
  implements VideoConnectionRepository
{
  private readonly items = new Map<string, VideoConnection>()

  async save(connection: VideoConnection): Promise<void> {
    this.items.set(connection.id as string, connection)
  }

  async findByOwner(
    ownerId: EntityId,
    provider: VideoProviderName,
  ): Promise<VideoConnection | null> {
    return (
      [...this.items.values()].find(
        item => item.isOwnedBy(ownerId) && item.provider === provider,
      ) ?? null
    )
  }

  async findByExternalAccount(
    provider: VideoProviderName,
    externalAccountId: string,
  ): Promise<VideoConnection | null> {
    return (
      [...this.items.values()].find(
        item =>
          item.provider === provider &&
          item.externalAccountId === externalAccountId,
      ) ?? null
    )
  }

  async listByOwner(ownerId: EntityId): Promise<VideoConnection[]> {
    return [...this.items.values()].filter(item => item.isOwnedBy(ownerId))
  }

  async delete(id: EntityId): Promise<void> {
    this.items.delete(id as string)
  }
}
