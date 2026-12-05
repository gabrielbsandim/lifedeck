import { describe, expect, it, vi } from 'vitest'
import {
  CalendarConnection,
  VideoConnection,
  asEntityId,
  type CalendarProviderName,
  type VideoProviderName,
} from '@lifedeck/domain'
import type { CalendarProvider } from '@/ports/calendar-provider'
import { makeRevokeProviderGrants } from '@/shared/revoke-provider-grants'
import { FakeVideoMeetingProvider } from '@/testing/fake-video-meeting-provider'
import { ID } from '@/testing/fakes'
import { InMemoryCalendarConnectionRepository } from '@/testing/in-memory-calendar-connection-repository'
import { InMemoryVideoConnectionRepository } from '@/testing/in-memory-video-connection-repository'

const NOW = new Date('2026-12-05T12:00:00.000Z')

function calendar(
  id: string,
  provider: CalendarProviderName,
  refreshToken: string | null,
) {
  return CalendarConnection.create({
    id: asEntityId(id),
    ownerId: ID.user,
    provider,
    accessToken: `access-${provider}`,
    refreshToken,
    tokenExpiresAt: NOW,
    now: NOW,
  })
}

function video(id: string, provider: VideoProviderName) {
  return VideoConnection.create({
    id: asEntityId(id),
    ownerId: ID.user,
    provider,
    externalAccountId: `account-${provider}`,
    accountEmail: null,
    accessToken: `access-${provider}`,
    refreshToken: `refresh-${provider}`,
    tokenExpiresAt: NOW,
    now: NOW,
  })
}

async function setup() {
  const calendarConnections = new InMemoryCalendarConnectionRepository()
  const videoConnections = new InMemoryVideoConnectionRepository()
  const google = { revokeGrant: vi.fn(async (_token: string) => {}) }
  const zoom = Object.assign(new FakeVideoMeetingProvider('zoom'), {
    revokeGrant: vi.fn(async (_token: string) => {}),
  })
  const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn() }
  const revoke = makeRevokeProviderGrants({
    calendarConnections,
    calendarProviders: {
      get: provider =>
        (provider === 'google' ? google : {}) as unknown as CalendarProvider,
    },
    videoConnections,
    videoProviders: {
      get: provider => {
        if (provider === 'zoom') return zoom
        if (provider === 'teams') return new FakeVideoMeetingProvider('teams')
        return null
      },
    },
    logger,
  })
  return { calendarConnections, videoConnections, google, zoom, logger, revoke }
}

describe('revokeProviderGrants', () => {
  it('revokes every grant the provider can end', async () => {
    const ctx = await setup()
    await ctx.calendarConnections.save(
      calendar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'google', 'refresh-g'),
    )
    await ctx.calendarConnections.save(
      calendar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'google', null),
    )
    await ctx.calendarConnections.save(
      calendar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'apple', null),
    )
    await ctx.videoConnections.save(
      video('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'zoom'),
    )
    await ctx.videoConnections.save(
      video('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'teams'),
    )
    await ctx.videoConnections.save(
      video('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'meet'),
    )

    await ctx.revoke(ID.user)

    expect(ctx.google.revokeGrant.mock.calls).toEqual([
      ['refresh-g'],
      ['access-google'],
    ])
    expect(ctx.zoom.revokeGrant.mock.calls).toEqual([['refresh-zoom']])
    expect(ctx.logger.warn).not.toHaveBeenCalled()
  })

  it('does nothing for an account with no connection', async () => {
    const ctx = await setup()

    await ctx.revoke(ID.user)

    expect(ctx.google.revokeGrant).not.toHaveBeenCalled()
  })

  it('logs a provider that fails and still revokes the others', async () => {
    const ctx = await setup()
    await ctx.calendarConnections.save(
      calendar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'google', 'refresh-g'),
    )
    await ctx.videoConnections.save(
      video('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'zoom'),
    )
    ctx.google.revokeGrant.mockRejectedValue(new Error('down'))

    await expect(ctx.revoke(ID.user)).resolves.toBeUndefined()

    expect(ctx.zoom.revokeGrant).toHaveBeenCalledTimes(1)
    expect(ctx.logger.warn).toHaveBeenCalledWith('provider grant not revoked', {
      provider: 'google',
      error: 'Error: down',
    })
  })
})
