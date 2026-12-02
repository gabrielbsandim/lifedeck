import {
  VIDEO_PROVIDERS,
  VideoConnection,
  asEntityId,
  type VideoProviderName,
} from '@lifedeck/domain'
import type { VideoConnectionView } from '@/dtos/video-connection-dto'
import { NotFoundError } from '@/errors/use-case-error'
import type { Clock } from '@/ports/clock'
import type { IdGenerator } from '@/ports/id-generator'
import type { VideoConnectionRepository } from '@/ports/video-connection-repository'
import type { VideoMeetingProviderRegistry } from '@/ports/video-meeting-provider'

type Dependencies = {
  videoConnections: VideoConnectionRepository
  videoProviders: VideoMeetingProviderRegistry
  ids: IdGenerator
  clock: Clock
}

export function makeVideoAccounts({
  videoConnections,
  videoProviders,
  ids,
  clock,
}: Dependencies) {
  function providerOf(name: VideoProviderName, ownerId?: string) {
    const provider = videoProviders.get(name, ownerId)
    if (!provider) {
      throw new NotFoundError('Video provider')
    }
    return provider
  }

  function authUrl(
    name: VideoProviderName,
    state: string,
    ownerId?: string,
  ): string {
    return providerOf(name, ownerId).authUrl(state)
  }

  // One account per provider: reconnecting the same account refreshes it, a
  // different account replaces it.
  async function connect(
    ownerId: string,
    name: VideoProviderName,
    code: string,
  ): Promise<void> {
    const owner = asEntityId(ownerId)
    const tokens = await providerOf(name, ownerId).exchangeCode(code)
    const existing = await videoConnections.findByOwner(owner, name)
    if (existing?.externalAccountId === tokens.externalAccountId) {
      existing.replaceTokens(tokens, clock.now())
      await videoConnections.save(existing)
      return
    }
    if (existing) {
      await videoConnections.delete(existing.id)
    }
    await videoConnections.save(
      VideoConnection.create({
        id: ids.generate(),
        ownerId: owner,
        provider: name,
        externalAccountId: tokens.externalAccountId,
        accountEmail: tokens.accountEmail,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        tokenExpiresAt: tokens.expiresAt,
        now: clock.now(),
      }),
    )
  }

  // Meetings already made stay on the provider and keep working; only new
  // bookings lose the automatic link.
  async function disconnect(
    ownerId: string,
    name: VideoProviderName,
  ): Promise<void> {
    const existing = await videoConnections.findByOwner(
      asEntityId(ownerId),
      name,
    )
    if (!existing) {
      throw new NotFoundError('Video connection')
    }
    await videoConnections.delete(existing.id)
  }

  async function revoke(
    name: VideoProviderName,
    externalAccountId: string,
  ): Promise<boolean> {
    const existing = await videoConnections.findByExternalAccount(
      name,
      externalAccountId,
    )
    if (!existing) {
      return false
    }
    await videoConnections.delete(existing.id)
    return true
  }

  async function list(ownerId: string): Promise<VideoConnectionView[]> {
    const owned = await videoConnections.listByOwner(asEntityId(ownerId))
    return VIDEO_PROVIDERS.map(name => {
      const found = owned.find(item => item.provider === name)
      return {
        provider: name,
        available: videoProviders.get(name, ownerId) !== null,
        connection: found
          ? {
              id: found.id as string,
              accountEmail: found.accountEmail,
              connectedAt: found.toJSON().createdAt.toISOString(),
            }
          : null,
      }
    })
  }

  return { authUrl, connect, disconnect, revoke, list }
}

export type VideoAccounts = ReturnType<typeof makeVideoAccounts>
