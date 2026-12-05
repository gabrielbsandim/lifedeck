import {
  VideoConnection,
  asEntityId,
  isVideoProvider,
  type EntityId,
  type VideoProviderName,
} from '@lifedeck/domain'
import type { VideoConnectionRepository } from '@lifedeck/application'
import type { PrismaClient } from '@prisma/client'
import type { TokenCipher } from '@/crypto/token-cipher'

type VideoConnectionRow = {
  id: string
  ownerId: string
  provider: string
  externalAccountId: string
  accountEmail: string | null
  accessToken: string
  refreshToken: string
  tokenExpiresAt: Date
  createdAt: Date
  updatedAt: Date
}

// A row whose provider is unknown or whose tokens no longer decrypt (a rotated
// key) reads as absent, so the host reconnects instead of every booking failing.
export function toDomainVideoConnection(
  row: VideoConnectionRow,
  cipher: TokenCipher,
): VideoConnection | null {
  if (!isVideoProvider(row.provider)) {
    return null
  }
  try {
    return VideoConnection.restore({
      ...row,
      id: asEntityId(row.id),
      ownerId: asEntityId(row.ownerId),
      provider: row.provider,
      accessToken: cipher.decrypt(row.accessToken),
      refreshToken: cipher.decrypt(row.refreshToken),
    })
  } catch {
    return null
  }
}

export class PrismaVideoConnectionRepository
  implements VideoConnectionRepository
{
  constructor(
    private readonly prisma: PrismaClient,
    private readonly cipher: TokenCipher,
  ) {}

  async save(connection: VideoConnection): Promise<void> {
    const { id, ownerId, provider, createdAt, ...props } = connection.toJSON()
    const secrets = {
      accessToken: this.cipher.encrypt(props.accessToken),
      refreshToken: this.cipher.encrypt(props.refreshToken),
    }
    await this.prisma.videoConnection.upsert({
      where: { id },
      create: { id, ownerId, provider, createdAt, ...props, ...secrets },
      update: { ...props, ...secrets },
    })
  }

  async findByOwner(
    ownerId: EntityId,
    provider: VideoProviderName,
  ): Promise<VideoConnection | null> {
    const row = await this.prisma.videoConnection.findUnique({
      where: { ownerId_provider: { ownerId, provider } },
    })
    return row ? toDomainVideoConnection(row, this.cipher) : null
  }

  async findByExternalAccount(
    provider: VideoProviderName,
    externalAccountId: string,
  ): Promise<VideoConnection | null> {
    const row = await this.prisma.videoConnection.findFirst({
      where: { provider, externalAccountId },
    })
    return row ? toDomainVideoConnection(row, this.cipher) : null
  }

  async listByOwner(ownerId: EntityId): Promise<VideoConnection[]> {
    const rows = await this.prisma.videoConnection.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'asc' },
    })
    return rows
      .map(row => toDomainVideoConnection(row, this.cipher))
      .filter((item): item is VideoConnection => item !== null)
  }

  async delete(id: EntityId): Promise<void> {
    await this.prisma.videoConnection.deleteMany({ where: { id } })
  }
}
