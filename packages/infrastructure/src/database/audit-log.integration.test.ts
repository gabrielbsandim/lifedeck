import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { User, asEntityId } from '@lifedeck/domain'
import { PrismaAuditLog } from '@/database/prisma-audit-log'
import { PrismaUserRepository } from '@/database/prisma-user-repository'

const prisma = new PrismaClient()
const USER = asEntityId('3f000000-0000-4000-8000-000000000001')
const EVENTS = [
  '3f000000-0000-4000-8000-0000000000a1',
  '3f000000-0000-4000-8000-0000000000a2',
]
const NOW = new Date('2026-12-05T12:00:00.000Z')

async function cleanUp() {
  await prisma.auditEvent.deleteMany({ where: { id: { in: EVENTS } } })
  await prisma.user.deleteMany({ where: { id: USER } })
}

beforeAll(async () => {
  await cleanUp()
  await new PrismaUserRepository(prisma).save(
    User.createGuest({
      id: USER,
      displayName: 'Audited user',
      locale: 'en',
      createdAt: NOW,
    }),
  )
})

afterAll(async () => {
  await cleanUp()
  await prisma.$disconnect()
})

describe('PrismaAuditLog', () => {
  it('stores an event with and without its optional fields', async () => {
    const log = new PrismaAuditLog(prisma)

    await log.record({
      id: EVENTS[0]!,
      action: 'api_key.created',
      userId: USER,
      metadata: { keyId: 'key-1' },
      requestId: 'req-1',
      occurredAt: NOW,
    })
    await log.record({
      id: EVENTS[1]!,
      action: 'auth.signed_in',
      userId: null,
      occurredAt: NOW,
    })

    const rows = await prisma.auditEvent.findMany({
      where: { id: { in: EVENTS } },
      orderBy: { id: 'asc' },
    })
    expect(rows).toEqual([
      {
        id: EVENTS[0],
        userId: USER,
        action: 'api_key.created',
        metadata: { keyId: 'key-1' },
        requestId: 'req-1',
        createdAt: NOW,
      },
      {
        id: EVENTS[1],
        userId: null,
        action: 'auth.signed_in',
        metadata: null,
        requestId: null,
        createdAt: NOW,
      },
    ])
  })

  it('lists the events of one user, newest first', async () => {
    const log = new PrismaAuditLog(prisma)
    const later = new Date(NOW.getTime() + 1000)
    await prisma.auditEvent.update({
      where: { id: EVENTS[1]! },
      data: { userId: USER, createdAt: later },
    })

    await expect(log.listByUser(USER, 10)).resolves.toEqual([
      {
        id: EVENTS[1],
        action: 'auth.signed_in',
        userId: USER,
        occurredAt: later,
      },
      {
        id: EVENTS[0],
        action: 'api_key.created',
        userId: USER,
        metadata: { keyId: 'key-1' },
        requestId: 'req-1',
        occurredAt: NOW,
      },
    ])
    await expect(log.listByUser(USER, 1)).resolves.toHaveLength(1)
  })

  it('outlives the account it describes', async () => {
    await prisma.user.deleteMany({ where: { id: USER } })

    await expect(
      prisma.auditEvent.count({ where: { userId: USER } }),
    ).resolves.toBe(2)
  })

  it('purges only what is older than the cutoff', async () => {
    const log = new PrismaAuditLog(prisma)
    const old = new Date('2020-01-01T00:00:00.000Z')
    await prisma.auditEvent.update({
      where: { id: EVENTS[1]! },
      data: { createdAt: old },
    })

    await expect(
      log.purgeBefore(new Date('2020-01-02T00:00:00.000Z')),
    ).resolves.toBe(1)
    await expect(
      prisma.auditEvent.findMany({
        where: { id: { in: EVENTS } },
        select: { id: true },
      }),
    ).resolves.toEqual([{ id: EVENTS[0] }])
  })
})
