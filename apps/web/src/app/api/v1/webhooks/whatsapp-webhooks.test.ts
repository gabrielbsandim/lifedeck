// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as NextServer from 'next/server'

const container = { handleInboundWhatsApp: vi.fn() }
const isFeatureEnabled = vi.fn()
const verifyWhatsAppSignature = vi.fn()
const parseInbound = vi.fn()
const isRedisConfigured = vi.fn()
const markMessageProcessed = vi.fn()
const releaseMessageClaim = vi.fn()
const checkWhatsappRateLimit = vi.fn()
const log = vi.fn()
const config = {
  whatsapp: {
    verifyToken: 'verify-me' as string | undefined,
    appSecret: 'meta-secret' as string | undefined,
    abracodeWebhookSecret: 'abracode-secret' as string | undefined,
  },
}
let background: Promise<void> = Promise.resolve()

vi.mock('next/server', async original => ({
  ...(await original<typeof NextServer>()),
  after: (task: () => Promise<void>) => {
    background = task()
  },
}))
vi.mock('@lifedeck/infrastructure', () => ({
  verifyWhatsAppSignature: (body: string, header: unknown, secret: string) =>
    verifyWhatsAppSignature(body, header, secret),
  parseInboundMessages: (payload: unknown) => parseInbound('meta', payload),
  parseAbracodeInbound: (payload: unknown) => parseInbound('abracode', payload),
}))
vi.mock('@/server/container', () => ({ getContainer: () => container }))
vi.mock('@/server/config', () => ({ appConfig: () => config }))
vi.mock('@/server/api/features', () => ({
  isFeatureEnabled: (feature: string) => isFeatureEnabled(feature),
}))
vi.mock('@/server/api/logger', () => ({
  log: (...args: unknown[]) => log(...args),
}))
vi.mock('@/server/api/rate-limit', () => ({
  checkWhatsappRateLimit: (key: string) => checkWhatsappRateLimit(key),
}))
vi.mock('@/server/api/whatsapp-dedup', () => ({
  isRedisConfigured: () => isRedisConfigured(),
  markMessageProcessed: (id: string) => markMessageProcessed(id),
  releaseMessageClaim: (id: string) => releaseMessageClaim(id),
}))

const meta = await import('@/app/api/v1/webhooks/whatsapp/route')
const abracode = await import('@/app/api/v1/webhooks/abracode/route')

const cases = [
  {
    name: 'meta',
    post: meta.POST,
    url: 'https://lifedeck.test/api/v1/webhooks/whatsapp',
    header: 'x-hub-signature-256',
    secret: 'meta-secret',
  },
  {
    name: 'abracode',
    post: abracode.POST,
    url: 'https://lifedeck.test/api/v1/webhooks/abracode',
    header: 'x-abracode-signature',
    secret: 'abracode-secret',
  },
]

const BODY = JSON.stringify({ entry: [] })
const TEXT = { from: '5511999', messageId: 'm-1', kind: 'text', text: 'oi' }

function deliver(each: (typeof cases)[number], body: string = BODY) {
  return each.post(
    new Request(each.url, {
      method: 'POST',
      headers: { [each.header]: 'sha256=abc' },
      body,
    }),
  )
}

describe.each(cases)('$name inbound webhook', each => {
  beforeEach(() => {
    vi.resetAllMocks()
    background = Promise.resolve()
    isFeatureEnabled.mockReturnValue(true)
    verifyWhatsAppSignature.mockReturnValue(true)
    isRedisConfigured.mockReturnValue(true)
    markMessageProcessed.mockResolvedValue(true)
    checkWhatsappRateLimit.mockResolvedValue({ ok: true })
    parseInbound.mockReturnValue([TEXT])
  })

  it('is not there while the feature is off', async () => {
    isFeatureEnabled.mockReturnValue(false)

    const response = await deliver(each)

    expect(response.status).toBe(404)
    expect(verifyWhatsAppSignature).not.toHaveBeenCalled()
  })

  it('refuses a body whose signature does not match its own secret', async () => {
    verifyWhatsAppSignature.mockReturnValue(false)

    const response = await deliver(each)

    expect(response.status).toBe(401)
    expect(verifyWhatsAppSignature).toHaveBeenCalledWith(
      BODY,
      'sha256=abc',
      each.secret,
    )
    expect(parseInbound).not.toHaveBeenCalled()
  })

  it('acknowledges and processes nothing when Redis is missing', async () => {
    isRedisConfigured.mockReturnValue(false)

    const response = await deliver(each)
    await background

    expect(response.status).toBe(200)
    expect(container.handleInboundWhatsApp).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith('error', expect.any(String))
  })

  it('hands a text message to the assistant after the acknowledgement', async () => {
    const response = await deliver(each)
    await background

    expect(response.status).toBe(200)
    expect(parseInbound).toHaveBeenCalledWith(each.name, { entry: [] })
    expect(checkWhatsappRateLimit).toHaveBeenCalledWith('whatsapp:5511999')
    expect(container.handleInboundWhatsApp).toHaveBeenCalledWith({
      from: '5511999',
      kind: 'text',
      text: 'oi',
    })
  })

  it('maps a button press and a media message', async () => {
    parseInbound.mockReturnValue([
      {
        from: '5511999',
        messageId: 'm-2',
        kind: 'button',
        buttonId: 'confirm',
        text: 'Sim',
      },
      { from: '5511999', messageId: 'm-3', kind: 'audio', mediaId: 'media-9' },
    ])

    await deliver(each)
    await background

    expect(container.handleInboundWhatsApp.mock.calls).toEqual([
      [{ from: '5511999', kind: 'button', buttonId: 'confirm', text: 'Sim' }],
      [{ from: '5511999', kind: 'audio', mediaId: 'media-9' }],
    ])
  })

  it('skips a message that was already seen', async () => {
    markMessageProcessed.mockResolvedValue(false)

    await deliver(each)
    await background

    expect(checkWhatsappRateLimit).not.toHaveBeenCalled()
    expect(container.handleInboundWhatsApp).not.toHaveBeenCalled()
  })

  it('drops a message from a sender over the limit, keeping its claim', async () => {
    checkWhatsappRateLimit.mockResolvedValue({ ok: false })

    await deliver(each)
    await background

    expect(container.handleInboundWhatsApp).not.toHaveBeenCalled()
    expect(releaseMessageClaim).not.toHaveBeenCalled()
  })

  it('releases the claim when the turn fails, so a retry can run it', async () => {
    container.handleInboundWhatsApp.mockRejectedValue(new Error('model down'))

    const response = await deliver(each)
    await background

    expect(response.status).toBe(200)
    expect(releaseMessageClaim).toHaveBeenCalledWith('m-1')
    expect(log).toHaveBeenCalledWith('error', expect.any(String), {
      error: 'Error: model down',
    })
  })

  it('does not release a claim it never took', async () => {
    markMessageProcessed.mockRejectedValue(new Error('redis down'))

    await deliver(each)
    await background

    expect(releaseMessageClaim).not.toHaveBeenCalled()
  })

  it('answers a body that is not JSON as a server error, not a crash', async () => {
    const response = await deliver(each, 'not json')

    expect(response.status).toBe(500)
  })
})

describe('meta subscription handshake', () => {
  const verify = (query: string) =>
    meta.GET(
      new Request(`https://lifedeck.test/api/v1/webhooks/whatsapp${query}`),
    )

  beforeEach(() => {
    vi.resetAllMocks()
    isFeatureEnabled.mockReturnValue(true)
    config.whatsapp.verifyToken = 'verify-me'
  })

  it('echoes the challenge for the right token', async () => {
    const response = await verify(
      '?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42',
    )

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('42')
  })

  it('answers an empty body when no challenge was sent', async () => {
    const response = await verify(
      '?hub.mode=subscribe&hub.verify_token=verify-me',
    )

    expect(await response.text()).toBe('')
  })

  it.each([
    ['a wrong token', '?hub.mode=subscribe&hub.verify_token=nope'],
    ['another mode', '?hub.mode=unsubscribe&hub.verify_token=verify-me'],
  ])('refuses %s', async (_, query) => {
    expect((await verify(query)).status).toBe(403)
  })

  it('refuses everything while no token is configured', async () => {
    config.whatsapp.verifyToken = undefined

    const response = await verify('?hub.mode=subscribe&hub.verify_token=')

    expect(response.status).toBe(403)
  })

  it('is not there while the feature is off', async () => {
    isFeatureEnabled.mockReturnValue(false)

    expect((await verify('?hub.mode=subscribe')).status).toBe(404)
  })
})
