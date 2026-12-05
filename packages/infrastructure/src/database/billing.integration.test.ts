import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PrismaClient } from '@prisma/client'
import {
  BillingCustomer,
  CheckoutIntent,
  User,
  asEntityId,
} from '@lifedeck/domain'
import { PrismaBillingCustomerRepository } from '@/database/prisma-billing-customer-repository'
import { PrismaCheckoutIntentRepository } from '@/database/prisma-checkout-intent-repository'
import { PrismaSubscriptionRepository } from '@/database/prisma-subscription-repository'
import { PrismaUserRepository } from '@/database/prisma-user-repository'
import {
  toDomainSubscription,
  type SubscriptionRecord,
} from '@/database/subscription-record'

const prisma = new PrismaClient()

const id = (suffix: string) =>
  asEntityId(`4b000000-0000-4000-8000-${suffix.padStart(12, '0')}`)
const USER = id('a1')
const INTENTS = [id('c1'), id('c2')]
const NOW = new Date('2026-04-10T12:00:00.000Z')
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000)

async function clean() {
  await prisma.checkoutIntent.deleteMany({ where: { id: { in: INTENTS } } })
  await prisma.billingCustomer.deleteMany({ where: { userId: USER } })
  await prisma.user.deleteMany({ where: { id: USER } })
}

beforeAll(async () => {
  await clean()
  await new PrismaUserRepository(prisma).save(
    User.createGuest({
      id: USER,
      displayName: 'Billing',
      locale: 'en',
      createdAt: NOW,
    }),
  )
})

afterAll(async () => {
  await clean()
  await prisma.$disconnect()
})

describe('PrismaBillingCustomerRepository', () => {
  const customers = new PrismaBillingCustomerRepository(prisma)
  const customer = (suffix: string, customerId: string) =>
    BillingCustomer.restore({
      id: id(suffix),
      userId: USER,
      provider: 'stripe',
      customerId,
      createdAt: NOW,
    })

  it('keeps one customer per provider and user, replacing its provider id', async () => {
    await customers.save(customer('b1', 'cus_first'))
    await customers.save(customer('b2', 'cus_second'))

    const found = await customers.findByUser('stripe', USER)
    expect(found?.toJSON()).toMatchObject({
      id: id('b1'),
      customerId: 'cus_second',
    })
    expect(await customers.findByUser('asaas', USER)).toBeNull()
  })
})

describe('PrismaCheckoutIntentRepository', () => {
  const intents = new PrismaCheckoutIntentRepository(prisma)
  const intent = (suffix: string, createdAt: Date) =>
    CheckoutIntent.restore({
      id: id(suffix),
      provider: 'asaas',
      reference: 'ref-4b',
      createdAt,
    })

  it('answers the newest intent of a reference, per provider', async () => {
    await intents.save(intent('c1', NOW))
    await intents.save(intent('c2', later(1)))
    await intents.save(intent('c2', later(5)))

    const found = await intents.findByReference('asaas', 'ref-4b')
    expect(found?.toJSON()).toMatchObject({ id: id('c2'), createdAt: later(1) })
    expect(await intents.findByReference('stripe', 'ref-4b')).toBeNull()
  })
})

describe('PrismaSubscriptionRepository', () => {
  const subscriptions = new PrismaSubscriptionRepository(prisma)
  const subscription = (overrides: Partial<SubscriptionRecord>) =>
    toDomainSubscription({
      id: id('d1'),
      userId: USER,
      plan: 'pro',
      status: 'trialing',
      provider: 'stripe',
      providerRef: 'sub_4b_1',
      currentPeriodEnd: later(30),
      cancelAtPeriodEnd: false,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    })

  it('lets a second first-event for the same provider subscription update the row', async () => {
    await subscriptions.save(subscription({}))
    await subscriptions.save(
      subscription({ id: id('d2'), status: 'active', updatedAt: later(1) }),
    )

    const found = await subscriptions.findByProviderRef('stripe', 'sub_4b_1')
    expect(found?.toJSON()).toMatchObject({ id: id('d1'), status: 'active' })
    expect(await prisma.subscription.count({ where: { userId: USER } })).toBe(1)
  })

  it('answers the newest subscription of a user and lists them newest first', async () => {
    await subscriptions.save(
      subscription({
        id: id('d3'),
        plan: 'premium',
        provider: 'asaas',
        providerRef: 'sub_4b_2',
        createdAt: later(2),
        updatedAt: later(2),
      }),
    )

    expect((await subscriptions.findByUser(USER))?.id).toBe(id('d3'))
    expect((await subscriptions.listByUser(USER)).map(each => each.id)).toEqual(
      [id('d3'), id('d1')],
    )
    expect(
      await subscriptions.findByProviderRef('asaas', 'sub_4b_1'),
    ).toBeNull()
    expect(await subscriptions.findByUser(id('ff'))).toBeNull()
  })
})
