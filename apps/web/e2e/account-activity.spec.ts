import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { prisma } from '@lifedeck/infrastructure'

const owners: string[] = []

test.afterAll(async () => {
  await prisma.auditEvent.deleteMany({ where: { userId: { in: owners } } })
  await prisma.user.deleteMany({ where: { id: { in: owners } } })
  await prisma.$disconnect()
})

test('a registered person reads their security activity in settings', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByLabel('Your name').fill('Ana Activity')
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByLabel('Add a task')).toBeVisible()

  const registered = await page.evaluate(
    async email => {
      const response = await fetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password: 'correct-horse-battery' }),
      })
      return (await response.json()) as { data: { id: string } }
    },
    `activity-${Date.now().toString(36)}@example.com`,
  )
  const userId = registered.data.id
  owners.push(userId)
  await prisma.auditEvent.create({
    data: {
      id: randomUUID(),
      userId,
      action: 'auth.password_changed',
      metadata: { reason: 'never-shown' },
      createdAt: new Date(),
    },
  })

  await page.goto('/settings')
  await page.getByRole('button', { name: 'Security' }).click()

  await expect(
    page.getByRole('heading', { name: 'Recent activity' }),
  ).toBeVisible()
  // The section is mounted for both layouts; a role query sees the shown one.
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Password changed' }),
  ).toBeVisible()
  await expect(page.getByText('never-shown')).toHaveCount(0)

  const response = await page.request.get('/api/v1/account/activity')
  const body = (await response.json()) as { data: Record<string, unknown>[] }
  expect(
    body.data.some(event => event.action === 'auth.password_changed'),
  ).toBe(true)
  expect(JSON.stringify(body)).not.toContain('never-shown')
})
