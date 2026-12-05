import { describe, expect, it } from 'vitest'
import { VideoConnection, asEntityId } from '@lifedeck/domain'
import type { PrismaClient } from '@prisma/client'
import {
  PrismaVideoConnectionRepository,
  toDomainVideoConnection,
} from '@/database/prisma-video-connection-repository'
import { createTokenCipher } from '@/crypto/token-cipher'

const CIPHER = createTokenCipher({ required: false })

type Row = Parameters<typeof toDomainVideoConnection>[0]

const NOW = new Date('2026-11-29T12:00:00.000Z')
const OWNER = asEntityId('11111111-0000-4000-8000-0000000000a1')

function fakePrisma() {
  const rows = new Map<string, Row>()
  const matches = (row: Row, where: Partial<Row>) =>
    Object.entries(where).every(
      ([key, value]) => row[key as keyof Row] === value,
    )
  const videoConnection = {
    upsert: async (args: {
      where: { id: string }
      create: Row
      update: Partial<Row>
    }) => {
      const existing = rows.get(args.where.id)
      rows.set(
        args.where.id,
        existing ? { ...existing, ...args.update } : args.create,
      )
    },
    findUnique: async (args: {
      where: { ownerId_provider: { ownerId: string; provider: string } }
    }) =>
      [...rows.values()].find(row =>
        matches(row, args.where.ownerId_provider),
      ) ?? null,
    findFirst: async (args: { where: Partial<Row> }) =>
      [...rows.values()].find(row => matches(row, args.where)) ?? null,
    findMany: async (args: { where: Partial<Row> }) =>
      [...rows.values()].filter(row => matches(row, args.where)),
    deleteMany: async (args: { where: { id: string } }) => {
      rows.delete(args.where.id)
    },
  }
  return { rows, prisma: { videoConnection } as unknown as PrismaClient }
}

function connection(provider: 'zoom' | 'teams' = 'zoom') {
  return VideoConnection.create({
    id: asEntityId(
      provider === 'zoom'
        ? '11111111-0000-4000-8000-000000000001'
        : '11111111-0000-4000-8000-000000000002',
    ),
    ownerId: OWNER,
    provider,
    externalAccountId: `${provider}-account`,
    accountEmail: 'ana@example.com',
    accessToken: 'access',
    refreshToken: 'refresh',
    tokenExpiresAt: NOW,
    now: NOW,
  })
}

describe('PrismaVideoConnectionRepository', () => {
  it('saves, finds, updates, lists and deletes', async () => {
    const { prisma } = fakePrisma()
    const repo = new PrismaVideoConnectionRepository(prisma, CIPHER)
    const zoom = connection()
    await repo.save(zoom)
    await repo.save(connection('teams'))
    expect((await repo.findByOwner(OWNER, 'zoom'))?.toJSON()).toEqual(
      zoom.toJSON(),
    )
    expect(
      (await repo.findByExternalAccount('teams', 'teams-account'))?.provider,
    ).toBe('teams')
    expect(await repo.findByExternalAccount('zoom', 'nobody')).toBeNull()
    expect(
      await repo.findByOwner(
        asEntityId('11111111-0000-4000-8000-0000000000b2'),
        'zoom',
      ),
    ).toBeNull()

    zoom.replaceTokens(
      { accessToken: 'access-2', refreshToken: 'refresh-2', expiresAt: NOW },
      NOW,
    )
    await repo.save(zoom)
    expect((await repo.findByOwner(OWNER, 'zoom'))?.accessToken).toBe(
      'access-2',
    )
    expect(await repo.listByOwner(OWNER)).toHaveLength(2)
    await repo.delete(zoom.id)
    expect(await repo.listByOwner(OWNER)).toHaveLength(1)
  })

  it('reads an unknown provider or an undecryptable token as absent', async () => {
    const { prisma, rows } = fakePrisma()
    const repo = new PrismaVideoConnectionRepository(prisma, CIPHER)
    await repo.save(connection())
    const row = [...rows.values()][0]!
    const keyed = createTokenCipher({ key: 'test-key', required: true })
    expect(
      toDomainVideoConnection({ ...row, provider: 'webex' }, CIPHER),
    ).toBeNull()
    expect(
      toDomainVideoConnection(
        { ...row, accessToken: 'enc:v1:aXY=:dGFn:Y3Q=' },
        keyed,
      ),
    ).toBeNull()
    rows.set(row.id, { ...row, provider: 'webex', ownerId: OWNER })
    expect(await repo.listByOwner(OWNER)).toEqual([])
  })
})
