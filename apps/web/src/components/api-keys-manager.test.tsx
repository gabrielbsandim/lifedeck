import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { getMessages } from '@lifedeck/i18n'
import { MessagesProvider } from '@/lib/i18n/messages-provider'
import { ApiKeysManager } from '@/components/api-keys-manager'

const keys = { data: undefined as unknown, isLoading: false }
const createKey = { mutate: vi.fn(), isPending: false }
const revokeKey = {
  mutate: vi.fn(),
  isPending: false,
  variables: undefined as string | undefined,
}

vi.mock('@/lib/api/use-api-keys', () => ({
  useApiKeys: () => keys,
  useCreateApiKey: () => createKey,
  useRevokeApiKey: () => revokeKey,
}))

const messages = getMessages('en')
const t = messages.developers

function apiKey(overrides: Record<string, unknown> = {}) {
  return {
    id: 'k1',
    name: 'CI key',
    prefix: 'ld_abc',
    scopes: ['tasks:read'],
    lastUsedAt: null,
    expiresAt: null,
    revokedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function renderManager() {
  render(
    <MessagesProvider locale="en" messages={messages}>
      <ApiKeysManager />
    </MessagesProvider>,
  )
}

function fillName(value: string) {
  fireEvent.change(screen.getByLabelText(t.name), { target: { value } })
}

describe('ApiKeysManager', () => {
  beforeEach(() => {
    keys.data = []
    keys.isLoading = false
    createKey.mutate.mockReset()
    createKey.isPending = false
    revokeKey.mutate.mockReset()
    revokeKey.isPending = false
    revokeKey.variables = undefined
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('links to the docs and the status page', () => {
    renderManager()

    expect(
      screen.getByRole('link', { name: `${t.docsLink} →` }),
    ).toHaveAttribute('href', '/docs')
    expect(
      screen.getByRole('link', { name: `${messages.status.title} →` }),
    ).toHaveAttribute('href', '/status')
  })

  it('shows skeletons while loading', () => {
    keys.isLoading = true
    keys.data = undefined

    renderManager()

    expect(screen.queryByText(t.empty)).not.toBeInTheDocument()
  })

  it('shows the empty state when there are no keys', () => {
    renderManager()

    expect(screen.getByText(t.empty)).toBeInTheDocument()
  })

  it('treats missing data as empty', () => {
    keys.data = undefined

    renderManager()

    expect(screen.getByText(t.empty)).toBeInTheDocument()
  })

  it('requires a name and at least one scope to generate', () => {
    renderManager()
    const generate = screen.getByRole('button', { name: t.generate })

    expect(generate).toBeDisabled()

    fillName('  ')
    expect(generate).toBeDisabled()

    fillName('Deploy')
    expect(generate).toBeEnabled()

    fireEvent.click(screen.getByLabelText('tasks:read'))
    expect(generate).toBeDisabled()
  })

  it('creates a key with the chosen scopes and expiry, then reveals the secret', async () => {
    createKey.mutate.mockImplementation(
      (_input: unknown, options: { onSuccess: (r: unknown) => void }) =>
        options.onSuccess({ ...apiKey(), secret: 'ld_secret_value' }),
    )
    renderManager()

    fillName('  Deploy ')
    fireEvent.click(screen.getByLabelText('tasks:write'))
    fireEvent.change(screen.getByLabelText(t.expiry), {
      target: { value: '30' },
    })
    fireEvent.click(screen.getByRole('button', { name: t.generate }))

    expect(createKey.mutate).toHaveBeenCalledWith(
      {
        name: 'Deploy',
        scopes: ['tasks:read', 'tasks:write'],
        expiresInDays: 30,
      },
      expect.any(Object),
    )
    expect(await screen.findByText('ld_secret_value')).toBeInTheDocument()
    expect(screen.getByText(t.createdTitle)).toBeInTheDocument()
    expect(screen.queryByLabelText(t.name)).not.toBeInTheDocument()
  })

  it('omits the expiry when the field is blank or not positive', () => {
    renderManager()

    fillName('Deploy')
    fireEvent.click(screen.getByRole('button', { name: t.generate }))
    expect(createKey.mutate.mock.calls[0]![0].expiresInDays).toBeUndefined()

    fireEvent.change(screen.getByLabelText(t.expiry), {
      target: { value: '0' },
    })
    fireEvent.submit(screen.getByLabelText(t.name).closest('form')!)
    expect(createKey.mutate.mock.calls[1]![0].expiresInDays).toBeUndefined()
  })

  it('copies the secret and then dismisses the reveal', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    createKey.mutate.mockImplementation(
      (_input: unknown, options: { onSuccess: (r: unknown) => void }) =>
        options.onSuccess({ ...apiKey(), secret: 'ld_secret_value' }),
    )
    renderManager()
    fillName('Deploy')
    fireEvent.click(screen.getByRole('button', { name: t.generate }))

    fireEvent.click(await screen.findByRole('button', { name: t.copy }))

    expect(writeText).toHaveBeenCalledWith('ld_secret_value')
    expect(
      await screen.findByRole('button', { name: t.copied }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: t.done }))

    expect(screen.getByLabelText(t.name)).toBeInTheDocument()
    expect(screen.queryByText('ld_secret_value')).not.toBeInTheDocument()
  })

  it('lists active keys with scopes, prefix and never-used label', () => {
    keys.data = [apiKey({ scopes: ['tasks:read', 'tasks:write'] })]

    renderManager()

    const item = screen.getByRole('listitem')
    expect(within(item).getByText('CI key')).toBeInTheDocument()
    expect(within(item).getByText('ld_abc…')).toBeInTheDocument()
    expect(within(item).getByText('tasks:write')).toBeInTheDocument()
    expect(within(item).getByText(t.neverUsed)).toBeInTheDocument()
  })

  it('shows the last used date', () => {
    keys.data = [apiKey({ lastUsedAt: '2026-03-04T12:00:00.000Z' })]

    renderManager()

    const label = within(screen.getByRole('listitem')).getByText(
      new RegExp(`^${t.lastUsed}: `),
    )
    expect(label.textContent).toMatch(/2026|3|4/)
  })

  it('revokes an active key', () => {
    keys.data = [apiKey()]

    renderManager()
    fireEvent.click(screen.getByRole('button', { name: t.revoke }))

    expect(revokeKey.mutate).toHaveBeenCalledWith('k1')
  })

  it('marks a revoked key without a revoke button', () => {
    keys.data = [apiKey({ revokedAt: '2026-02-01T00:00:00.000Z' })]

    renderManager()

    expect(screen.getByText(t.revokedBadge)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: t.revoke }),
    ).not.toBeInTheDocument()
  })

  it('marks an expired key', () => {
    keys.data = [apiKey({ expiresAt: '2020-01-01T00:00:00.000Z' })]

    renderManager()

    expect(screen.getByText(t.expiredBadge)).toBeInTheDocument()
  })

  it('keeps a key with a future expiry revocable', () => {
    keys.data = [apiKey({ expiresAt: '2999-01-01T00:00:00.000Z' })]

    renderManager()

    expect(screen.getByRole('button', { name: t.revoke })).toBeInTheDocument()
  })

  it('shows loading on the key being revoked only', async () => {
    keys.data = [apiKey(), apiKey({ id: 'k2', name: 'Other' })]
    revokeKey.isPending = true
    revokeKey.variables = 'k2'

    renderManager()

    await waitFor(() => {
      const buttons = screen.getAllByRole('button', { name: t.revoke })
      expect(buttons).toHaveLength(2)
    })
    const [first, second] = screen.getAllByRole('button', { name: t.revoke })
    expect(first).toBeEnabled()
    expect(second).toBeDisabled()
  })
})
