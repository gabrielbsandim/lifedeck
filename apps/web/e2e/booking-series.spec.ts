import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import {
  BookingClient,
  BookingPage,
  BookingService,
  User,
  asEntityId,
} from '@lifedeck/domain'
import {
  PrismaAvailabilityRepository,
  PrismaBookingClientRepository,
  PrismaBookingPageRepository,
  PrismaBookingServiceRepository,
  PrismaUserRepository,
  prisma,
  createTokenCipher,
} from '@lifedeck/infrastructure'

// Runs with FEATURES_V2 and FEATURE_BOOKING on (see playwright.config.ts).
const slug = `series-${Date.now().toString(36)}`
const ownerId = asEntityId(randomUUID())
const owners: string[] = [ownerId]

test.use({ timezoneId: 'America/Sao_Paulo' })

test.beforeAll(async () => {
  const now = new Date()
  await new PrismaUserRepository(prisma).save(
    User.createGuest({
      id: ownerId,
      displayName: 'Lia Host',
      locale: 'en',
      timezone: 'UTC',
      createdAt: now,
    }),
  )
  await prisma.subscription.create({
    data: {
      userId: ownerId,
      plan: 'pro',
      status: 'active',
      provider: 'stripe',
      providerRef: `e2e-${ownerId}`,
    },
  })
  const page = BookingPage.create({
    id: asEntityId(randomUUID()),
    ownerId,
    slug,
    displayName: 'Lia Host',
    timezone: 'UTC',
    locale: 'en',
    now,
  })
  await new PrismaBookingPageRepository(prisma).save(page)
  await new PrismaBookingServiceRepository(prisma).save(
    BookingService.create({
      id: asEntityId(randomUUID()),
      ownerId,
      pageId: page.id,
      name: 'English class',
      durationMin: 30,
      minNoticeMin: 0,
      maxHorizonDays: 60,
      allowRecurring: true,
      location: { kind: 'online-link', url: 'https://meet.example/lia' },
      position: 0,
      now,
    }),
  )
  await new PrismaAvailabilityRepository(prisma).replaceWeekly(
    page.id,
    [0, 1, 2, 3, 4, 5, 6].map(weekday => ({
      weekday,
      startMinute: 0,
      endMinute: 1440,
    })),
  )
})

test.afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: owners } } })
  await prisma.$disconnect()
})

test('a client books a weekly series and cancels the rest of it', async ({
  page,
}) => {
  await page.goto(`/b/${slug}`)
  await page.getByRole('link', { name: /English class/ }).click()
  await page.getByRole('tab').nth(1).click()
  await page
    .getByRole('button', { name: /^\d\d:\d\d/ })
    .first()
    .click()

  await page.getByLabel('Name').fill('Rita Client')
  await page.getByLabel('Email').fill('rita.series-e2e@example.com')
  await page.getByLabel(/Repeat every week/).check()
  await page.getByRole('combobox', { name: 'Sessions' }).selectOption('4')
  await page.getByRole('button', { name: 'Check dates' }).click()
  await expect(page.getByText('All 4 dates are free.')).toBeVisible()
  await page.getByRole('button', { name: 'Book' }).click()

  await expect(page.getByText('4 sessions booked.')).toBeVisible()
  const sessions = await prisma.booking.findMany({
    where: { ownerId },
    orderBy: { startsAt: 'asc' },
  })
  expect(sessions).toHaveLength(4)
  expect(new Set(sessions.map(row => row.seriesId)).size).toBe(1)
  expect(sessions[0]!.seriesId).not.toBeNull()
  const week = 7 * 86_400_000
  expect(
    sessions[3]!.startsAt.getTime() - sessions[0]!.startsAt.getTime(),
  ).toBe(3 * week)

  await page.getByRole('link', { name: 'Reschedule or cancel' }).click()
  await expect(
    page.getByText('Part of a weekly series: 4 sessions from this one on.'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Cancel booking' }).click()
  await page.getByLabel('Cancel this and the following sessions').check()
  await page.getByRole('button', { name: 'Yes, cancel' }).click()
  await expect(page.getByText('Cancelled')).toBeVisible()

  const statuses = await prisma.booking.findMany({
    where: { ownerId },
    select: { status: true },
  })
  expect(statuses.map(row => row.status)).toEqual(Array(4).fill('cancelled'))
})

async function proGuest(page: Page, name: string): Promise<string> {
  await page.goto('/')
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByLabel('Add a task')).toBeVisible()
  const me = await page.request.get('/api/v1/sessions/me')
  const { data } = (await me.json()) as { data: { id: string } }
  owners.push(data.id)
  await prisma.subscription.create({
    data: {
      userId: data.id,
      plan: 'pro',
      status: 'active',
      provider: 'stripe',
      providerRef: `e2e-${data.id}`,
    },
  })
  return data.id
}

test('a host books a weekly series for a client and cancels it whole', async ({
  page,
}) => {
  const hostId = asEntityId(await proGuest(page, 'Teo Host'))
  await page.goto('/booking')
  await page.getByLabel('Link', { exact: true }).fill(`teo-${slug}`)
  await expect(page.getByText('This link is free')).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Guitar lesson')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Publish page' }).click()
  await expect(page.getByText('Your booking link')).toBeVisible()

  await new PrismaBookingClientRepository(
    prisma,
    createTokenCipher({ key: process.env.CALENDAR_TOKEN_KEY, required: false }),
  ).save(
    BookingClient.create({
      id: asEntityId(randomUUID()),
      ownerId: hostId,
      name: 'Davi Client',
      email: 'davi.series-e2e@example.com',
      now: new Date(),
    }),
  )
  await page.reload()

  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
  await page.getByRole('button', { name: 'New booking' }).click()
  const dialog = page.getByRole('dialog', { name: 'Book for a client' })
  await expect(dialog.getByLabel('Client')).toHaveValue(/.+/)
  await dialog.getByLabel('Date').fill(day)
  await dialog.getByLabel('Time').fill('10:00')
  await dialog.getByLabel('Repeat every week').check()
  await dialog.getByLabel('Sessions').selectOption('3')
  await dialog.getByLabel('Book outside my hours').check()
  await dialog.getByRole('button', { name: 'Check dates' }).click()
  await expect(dialog.getByRole('listitem')).toHaveCount(3)
  await dialog.getByRole('button', { name: 'Book' }).click()
  await expect(dialog.getByText('3 sessions booked.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()

  const rows = await prisma.booking.findMany({ where: { ownerId: hostId } })
  expect(rows).toHaveLength(3)
  expect(rows.every(row => row.source === 'host')).toBe(true)
  expect(new Set(rows.map(row => row.seriesId)).size).toBe(1)

  await page.reload()
  await expect(page.getByText('Weekly').first()).toBeVisible()
  await page.getByRole('button', { name: 'Cancel booking' }).first().click()
  const ask = page.getByRole('dialog', { name: 'Cancel booking' })
  await ask.getByLabel('Also the following sessions of this series').check()
  await ask.getByRole('button', { name: 'Cancel booking' }).click()
  await expect(ask).toHaveCount(0)

  await expect
    .poll(async () =>
      (
        await prisma.booking.findMany({
          where: { ownerId: hostId },
          select: { status: true },
        })
      ).map(row => row.status),
    )
    .toEqual(Array(3).fill('cancelled'))
})

test.describe('on a 360 px phone', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('the repeat controls fit the screen', async ({ page }) => {
    const overflow = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
    await page.goto(`/b/${slug}`)
    await page.getByRole('link', { name: /English class/ }).click()
    await page.getByRole('tab').nth(2).click()
    await page
      .getByRole('button', { name: /^\d\d:\d\d/ })
      .first()
      .click()
    await page.getByLabel(/Repeat every week/).check()
    await page.getByRole('button', { name: 'Check dates' }).click()
    await expect(page.getByText('All 4 dates are free.')).toBeVisible()
    expect(await overflow()).toBeLessThanOrEqual(0)
  })
})
