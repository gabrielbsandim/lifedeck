import { describe, expect, it, vi } from 'vitest'
import {
  ChannelIdentity,
  User,
  asEntityId,
  type Entitlement,
} from '@lifedeck/domain'
import { InMemoryChannelIdentityRepository } from '@/testing/in-memory-channel-identity-repository'
import { InMemoryConversationStore } from '@/fallback/in-memory-conversation-store'
import { InMemoryUserRepository } from '@/testing/in-memory-user-repository'
import { InMemoryTurnLock } from '@/fallback/in-memory-turn-lock'
import {
  InMemoryPairingGuessLimiter,
  MAX_PAIRING_MISSES,
} from '@/fallback/in-memory-pairing-guess-limiter'
import type { AgentReply, AgentRunInput } from '@/ports/agent-runner'
import type { TurnLock } from '@/ports/turn-lock'
import {
  MediaUnderstandingUnavailableError,
  ModelRateLimitedError,
  QuotaExceededError,
  RegistrationRequiredError,
} from '@/errors/use-case-error'
import { FixedClock, ID } from '@/testing/fakes'
import {
  ASSISTANT_ERROR_MESSAGE,
  ASSISTANT_LOCKED_MESSAGE,
  ASSISTANT_MEDIA_UNAVAILABLE_MESSAGE,
  ASSISTANT_QUOTA_MESSAGE,
  PAIR_GUIDANCE_MESSAGE,
  PAIR_LINKED_MESSAGE,
  PAIR_WRONG_NUMBER_MESSAGE,
  WHATSAPP_COPY,
  makeHandleInboundWhatsApp,
} from '@/use-cases/handle-inbound-whatsapp'

const NOW = new Date('2026-06-24T10:00:00.000Z')
const FROM = '5511999990000'

type Options = {
  entitled?: boolean
  grants?: Entitlement[]
  consumeCredits?: (userId: string, operation: string) => Promise<unknown>
  agentRun?: (input: AgentRunInput) => Promise<AgentReply>
  mediaAvailable?: boolean
  userLocale?: string
  turnLock?: TurnLock
}

function setup(options: Options = {}) {
  const channelIdentities = new InMemoryChannelIdentityRepository()
  const users = new InMemoryUserRepository()
  if (options.userLocale) {
    const user = User.createGuest({
      id: ID.user,
      displayName: 'Tester',
      locale: options.userLocale,
      createdAt: NOW,
    })
    void users.save(user)
  }
  const conversations = new InMemoryConversationStore()
  const sendText = vi.fn().mockResolvedValue(undefined)
  const sendTemplate = vi.fn().mockResolvedValue(undefined)
  const fetchMedia = vi
    .fn()
    .mockResolvedValue({ data: new ArrayBuffer(8), mimeType: 'audio/ogg' })
  const consume = vi.fn(options.consumeCredits ?? (async () => ({})))
  const refund = vi.fn(async () => ({}))
  const run = vi.fn(options.agentRun ?? (async () => ({ text: 'Done.' })))
  const transcribe = vi.fn().mockResolvedValue('remind me to call mom')
  const describe = vi.fn().mockResolvedValue('a photo of a receipt')
  const mediaAvailable = options.mediaAvailable ?? true
  const markActive = vi.fn().mockResolvedValue(undefined)
  const pairingGuesses = new InMemoryPairingGuessLimiter()
  const handleInboundWhatsApp = makeHandleInboundWhatsApp({
    channelIdentities,
    users,
    messaging: {
      sendText,
      sendTemplate,
      sendButtons: vi.fn().mockResolvedValue(undefined),
      fetchMedia,
    },
    entitlements: {
      for: async () => ({
        plan: 'pro' as const,
        entitlements:
          options.grants ??
          (options.entitled === false
            ? []
            : (['whatsappAssistant'] as Entitlement[])),
      }),
    },
    consumeCredits: consume,
    refundCredits: refund,
    agent: { run },
    conversations,
    transcriber: { transcribe, isAvailable: () => mediaAvailable },
    visionReader: { describe, isAvailable: () => mediaAvailable },
    clock: new FixedClock(NOW),
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
    whatsappSession: { markActive, isOpen: async () => false },
    turnLock: options.turnLock ?? new InMemoryTurnLock(),
    pairingGuesses,
  })
  return {
    channelIdentities,
    conversations,
    sendText,
    fetchMedia,
    consume,
    refund,
    run,
    transcribe,
    describe,
    markActive,
    handleInboundWhatsApp,
  }
}

function pending(
  code: string,
  pairingExpiresAt = new Date('2026-06-24T10:10:00.000Z'),
  targetAddress = FROM,
): ChannelIdentity {
  return ChannelIdentity.create({
    id: ID.verification,
    userId: asEntityId(ID.user),
    channel: 'whatsapp',
    targetAddress,
    pairingCode: code,
    pairingExpiresAt,
    now: NOW,
  })
}

async function verified(
  channelIdentities: InMemoryChannelIdentityRepository,
): Promise<void> {
  const identity = pending('111111')
  identity.verify(FROM, NOW)
  await channelIdentities.save(identity)
}

describe('handleInboundWhatsApp', () => {
  it('runs the assistant for a verified, entitled number', async () => {
    const ctx = setup({ agentRun: async () => ({ text: 'Added milk.' }) })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'buy milk',
    })

    expect(result).toEqual({ action: 'reply' })
    expect(ctx.consume).toHaveBeenCalledWith(ID.user, 'assistantText')
    expect(ctx.run).toHaveBeenCalledWith({
      userId: ID.user,
      message: 'buy milk',
      history: [],
      model: 'flash',
      entitlements: ['whatsappAssistant'],
    })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, 'Added milk.')
    const stored = await ctx.conversations.load(ID.user)
    expect(stored).toEqual([
      { role: 'user', content: 'buy milk' },
      { role: 'assistant', content: 'Added milk.' },
    ])
  })

  it('runs the assistant with a tapped button title as the user turn', async () => {
    const ctx = setup({
      agentRun: async () => ({ text: 'Moved to tomorrow.' }),
    })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'button',
      buttonId: 'nudge_yes:task-1',
      text: 'Yes, reschedule',
    })

    expect(result).toEqual({ action: 'reply' })
    expect(ctx.run).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Yes, reschedule' }),
    )
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, 'Moved to tomorrow.')
    const stored = await ctx.conversations.load(ID.user)
    expect(stored).toEqual([
      { role: 'user', content: 'Yes, reschedule' },
      { role: 'assistant', content: 'Moved to tomorrow.' },
    ])
  })

  it('passes the plan entitlements to the agent so tools can be gated', async () => {
    const ctx = setup({
      grants: ['whatsappAssistant', 'calendarSync', 'smartScheduling'],
    })
    await verified(ctx.channelIdentities)

    await ctx.handleInboundWhatsApp({ from: FROM, kind: 'text', text: 'hi' })

    expect(ctx.run).toHaveBeenCalledWith(
      expect.objectContaining({
        entitlements: ['whatsappAssistant', 'calendarSync', 'smartScheduling'],
      }),
    )
  })

  it('falls back to a confirmation when the model returns no text', async () => {
    const ctx = setup({ agentRun: async () => ({ text: '  ' }) })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'move it to 10',
    })

    expect(result).toEqual({ action: 'reply' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, 'Done.')
    const stored = await ctx.conversations.load(ID.user)
    expect(stored).toEqual([
      { role: 'user', content: 'move it to 10' },
      { role: 'assistant', content: 'Done.' },
    ])
  })

  it('passes prior history to the agent', async () => {
    const ctx = setup()
    await verified(ctx.channelIdentities)
    await ctx.conversations.append(ID.user, [
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'hello' },
    ])

    await ctx.handleInboundWhatsApp({ from: FROM, kind: 'text', text: 'again' })

    expect(ctx.run).toHaveBeenCalledWith({
      userId: ID.user,
      message: 'again',
      history: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'hello' },
      ],
      model: 'flash',
      entitlements: ['whatsappAssistant'],
    })
  })

  it('opens the 24h whatsapp window for a verified sender', async () => {
    const ctx = setup()
    await verified(ctx.channelIdentities)

    await ctx.handleInboundWhatsApp({ from: FROM, kind: 'text', text: 'hi' })

    expect(ctx.markActive).toHaveBeenCalledWith('+5511999990000')
  })

  it('still replies when opening the whatsapp window fails', async () => {
    const ctx = setup({ agentRun: async () => ({ text: 'Added milk.' }) })
    await verified(ctx.channelIdentities)
    ctx.markActive.mockRejectedValueOnce(new Error('session store down'))

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'buy milk',
    })

    expect(result).toEqual({ action: 'reply' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, 'Added milk.')
  })

  it('denies a verified number without the assistant entitlement', async () => {
    const ctx = setup({ entitled: false })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'hi',
    })

    expect(result).toEqual({ action: 'denied' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, ASSISTANT_LOCKED_MESSAGE)
    expect(ctx.run).not.toHaveBeenCalled()
  })

  it('replies with the quota message when credits are exhausted', async () => {
    const ctx = setup({
      consumeCredits: async () => {
        throw new QuotaExceededError('fiveHour', 5, 5)
      },
    })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'hi',
    })

    expect(result).toEqual({ action: 'quota' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, ASSISTANT_QUOTA_MESSAGE)
    expect(ctx.run).not.toHaveBeenCalled()
  })

  it('tells a guest to create an account and runs nothing', async () => {
    const ctx = setup({
      consumeCredits: async () => {
        throw new RegistrationRequiredError()
      },
    })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'hi',
    })

    expect(result).toEqual({ action: 'registration' })
    expect(ctx.sendText).toHaveBeenCalledWith(
      FROM,
      WHATSAPP_COPY.en.assistantGuest,
    )
    expect(ctx.run).not.toHaveBeenCalled()
  })

  it('replies with an error instead of going silent when metering fails', async () => {
    const ctx = setup({
      consumeCredits: async () => {
        // A backend hiccup that is not a quota rejection — historically this
        // escaped to the webhook and the user got no reply at all.
        throw new TypeError('undefined is not iterable')
      },
    })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'audio',
      mediaId: 'media-1',
    })

    expect(result).toEqual({ action: 'error' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, ASSISTANT_ERROR_MESSAGE)
    // Nothing was charged, so there is nothing to refund and no model call.
    expect(ctx.refund).not.toHaveBeenCalled()
    expect(ctx.run).not.toHaveBeenCalled()
  })

  it('still delivers the reply when persisting history fails', async () => {
    const ctx = setup({ agentRun: async () => ({ text: 'Added milk.' }) })
    await verified(ctx.channelIdentities)
    vi.spyOn(ctx.conversations, 'append').mockRejectedValueOnce(
      new Error('redis down'),
    )

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'buy milk',
    })

    expect(result).toEqual({ action: 'reply' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, 'Added milk.')
  })

  it('replies with an error message when the agent throws', async () => {
    const ctx = setup({
      agentRun: async () => {
        throw new Error('model down')
      },
    })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'hi',
    })

    expect(result).toEqual({ action: 'error' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, ASSISTANT_ERROR_MESSAGE)
    // The metered credit is refunded since the reply never happened, using the
    // same user and operation it was charged with.
    expect(ctx.consume).toHaveBeenCalledOnce()
    expect(ctx.refund).toHaveBeenCalledWith(
      ...(ctx.consume.mock.calls[0] ?? []),
    )
  })

  it('tells the user to slow down when the model is rate limited', async () => {
    const ctx = setup({
      agentRun: async () => {
        throw new ModelRateLimitedError()
      },
    })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'change it to 9',
    })

    expect(result).toEqual({ action: 'error' })
    expect(ctx.sendText).toHaveBeenCalledWith(
      FROM,
      expect.stringContaining('handling a lot of messages'),
    )
    expect(ctx.refund).toHaveBeenCalledWith(
      ...(ctx.consume.mock.calls[0] ?? []),
    )
  })

  it('links a number when the text matches a pending code', async () => {
    const ctx = setup()
    await ctx.channelIdentities.save(pending('123456'))

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: ' 123456 ',
    })

    expect(result).toEqual({ action: 'linked' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, PAIR_LINKED_MESSAGE)
    const linked = await ctx.channelIdentities.findByAddress(
      'whatsapp',
      '+5511999990000',
    )
    expect(linked?.isVerified()).toBe(true)
  })

  it('confirms a bare code in the language of the account it links', async () => {
    const ctx = setup({ userLocale: 'pt' })
    await ctx.channelIdentities.save(pending('123456'))

    await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: '123456',
    })

    expect(ctx.sendText).toHaveBeenCalledWith(FROM, WHATSAPP_COPY.pt.pairLinked)
  })

  it('refuses a bare code from another number in the account language', async () => {
    const ctx = setup({ userLocale: 'es' })
    await ctx.channelIdentities.save(
      pending('123456', undefined, '5511777770000'),
    )

    await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: '123456',
    })

    expect(ctx.sendText).toHaveBeenCalledWith(
      FROM,
      WHATSAPP_COPY.es.pairWrongNumber,
    )
  })

  it('confirms a worded code in the language it was written in', async () => {
    const ctx = setup({ userLocale: 'en' })
    await ctx.channelIdentities.save(pending('123456'))

    await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'Olá! Quero ativar meu assistente do Life Deck. Meu código: 123456',
    })

    expect(ctx.sendText).toHaveBeenCalledWith(FROM, WHATSAPP_COPY.pt.pairLinked)
  })

  it('links when the code arrives inside the friendly pairing sentence', async () => {
    const ctx = setup()
    await ctx.channelIdentities.save(pending('123456'))

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'Olá! Quero ativar meu assistente do Life Deck. Meu código: 123456',
    })

    expect(result).toEqual({ action: 'linked' })
    const linked = await ctx.channelIdentities.findByAddress(
      'whatsapp',
      '+5511999990000',
    )
    expect(linked?.isVerified()).toBe(true)
  })

  it('refuses to link when the code is sent from a number other than the target', async () => {
    const ctx = setup()
    await ctx.channelIdentities.save(
      pending('123456', undefined, '5511777770000'),
    )

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: '123456',
    })

    expect(result).toEqual({ action: 'mismatch' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, PAIR_WRONG_NUMBER_MESSAGE)
    const stored = await ctx.channelIdentities.findByAddress(
      'whatsapp',
      '+5511999990000',
    )
    expect(stored).toBeNull()
  })

  it('stops answering a number that keeps sending wrong codes, even once it sends the right one', async () => {
    const ctx = setup()
    await ctx.channelIdentities.save(pending('123456'))
    for (let guess = 0; guess < MAX_PAIRING_MISSES; guess++) {
      const miss = await ctx.handleInboundWhatsApp({
        from: FROM,
        kind: 'text',
        text: `00000${guess}`,
      })
      expect(miss).toEqual({ action: 'guidance' })
    }
    ctx.sendText.mockClear()

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: '123456',
    })

    expect(result).toEqual({ action: 'blocked' })
    expect(ctx.sendText).not.toHaveBeenCalled()
    expect(
      await ctx.channelIdentities.findByAddress('whatsapp', '+5511999990000'),
    ).toBeNull()
  })

  it('counts a right code sent from the wrong number as a miss', async () => {
    const ctx = setup()
    await ctx.channelIdentities.save(
      pending('123456', undefined, '5511777770000'),
    )
    for (let guess = 0; guess < MAX_PAIRING_MISSES; guess++) {
      await ctx.handleInboundWhatsApp({
        from: FROM,
        kind: 'text',
        text: '123456',
      })
    }

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: '123456',
    })

    expect(result).toEqual({ action: 'blocked' })
  })

  it('never counts a message with no code against the sender', async () => {
    const ctx = setup()
    await ctx.channelIdentities.save(pending('123456'))
    for (let turn = 0; turn <= MAX_PAIRING_MISSES; turn++) {
      await ctx.handleInboundWhatsApp({ from: FROM, kind: 'text', text: 'oi' })
    }

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: '123456',
    })

    expect(result).toEqual({ action: 'linked' })
  })

  it('guides instead of linking when the code has expired', async () => {
    const ctx = setup()
    await ctx.channelIdentities.save(
      pending('123456', new Date('2026-06-24T09:50:00.000Z')),
    )

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: '123456',
    })

    expect(result).toEqual({ action: 'guidance' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, PAIR_GUIDANCE_MESSAGE)
  })

  it('guides an unlinked number with no matching code', async () => {
    const ctx = setup()

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'hello',
    })

    expect(result).toEqual({ action: 'guidance' })
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, PAIR_GUIDANCE_MESSAGE)
  })

  it('guides an unknown number in the language it wrote in', async () => {
    const ctx = setup()

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'oi',
    })

    expect(result).toEqual({ action: 'guidance' })
    expect(ctx.sendText).toHaveBeenCalledWith(
      FROM,
      WHATSAPP_COPY.pt.pairGuidance,
    )
  })

  it('replies to a paired number in the language of the message', async () => {
    const ctx = setup({ entitled: false, userLocale: 'es' })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'hello there, can you help me?',
    })

    expect(result).toEqual({ action: 'denied' })
    expect(ctx.sendText).toHaveBeenCalledWith(
      FROM,
      WHATSAPP_COPY.en.assistantLocked,
    )
  })

  it('answers a Portuguese message in Portuguese even with an English account', async () => {
    const ctx = setup({ entitled: false, userLocale: 'en' })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'o que tenho de tarefas para amanhã?',
    })

    expect(result).toEqual({ action: 'denied' })
    expect(ctx.sendText).toHaveBeenCalledWith(
      FROM,
      WHATSAPP_COPY.pt.assistantLocked,
    )
  })

  it('routes a long text from a premium user to the pro model', async () => {
    const ctx = setup({ grants: ['whatsappAssistant', 'premiumModel'] })
    await verified(ctx.channelIdentities)

    await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'please plan a detailed week of workouts and meals for me today',
    })

    expect(ctx.consume).toHaveBeenCalledWith(ID.user, 'assistantPro')
    expect(ctx.run).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'pro' }),
    )
  })

  it('keeps a short premium text on the flash model', async () => {
    const ctx = setup({ grants: ['whatsappAssistant', 'premiumModel'] })
    await verified(ctx.channelIdentities)

    await ctx.handleInboundWhatsApp({ from: FROM, kind: 'text', text: 'hi' })

    expect(ctx.consume).toHaveBeenCalledWith(ID.user, 'assistantText')
    expect(ctx.run).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'flash' }),
    )
  })

  it('understands an audio message directly and meters it as audio', async () => {
    const ctx = setup({ agentRun: async () => ({ text: 'Reminder set.' }) })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'audio',
      mediaId: 'media-1',
    })

    expect(result).toEqual({ action: 'reply' })
    expect(ctx.fetchMedia).toHaveBeenCalledWith('media-1')
    expect(ctx.consume).toHaveBeenCalledWith(ID.user, 'audioTranscription')
    // The audio goes straight to the agent; no separate transcription step.
    expect(ctx.transcribe).not.toHaveBeenCalled()
    expect(ctx.run).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ID.user,
        audio: { data: expect.anything(), mimeType: 'audio/ogg' },
        history: [],
        model: 'flash',
      }),
    )
  })

  it('falls back to transcription when direct audio understanding fails', async () => {
    const ctx = setup({ agentRun: async () => ({ text: 'Reminder set.' }) })
    await verified(ctx.channelIdentities)
    // The first (direct-audio) run fails with a non-rate-limit error; the retry
    // after transcription succeeds via the default agentRun.
    ctx.run.mockRejectedValueOnce(new Error('audio not understood'))

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'audio',
      mediaId: 'media-1',
    })

    expect(result).toEqual({ action: 'reply' })
    expect(ctx.transcribe).toHaveBeenCalled()
    expect(ctx.run).toHaveBeenCalledTimes(2)
    expect(ctx.run).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: 'remind me to call mom' }),
    )
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, 'Reminder set.')
  })

  it('falls back even when the direct-audio failure is not an Error object', async () => {
    const ctx = setup({ agentRun: async () => ({ text: 'Reminder set.' }) })
    await verified(ctx.channelIdentities)
    ctx.run.mockRejectedValueOnce('opaque failure')

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'audio',
      mediaId: 'media-1',
    })

    expect(result).toEqual({ action: 'reply' })
    expect(ctx.transcribe).toHaveBeenCalled()
    expect(ctx.sendText).toHaveBeenCalledWith(FROM, 'Reminder set.')
  })

  it('surfaces a rate limit on direct audio without a transcription fallback', async () => {
    const ctx = setup()
    await verified(ctx.channelIdentities)
    ctx.run.mockRejectedValueOnce(new ModelRateLimitedError())

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'audio',
      mediaId: 'media-1',
    })

    expect(result).toEqual({ action: 'error' })
    expect(ctx.sendText).toHaveBeenCalledWith(
      FROM,
      expect.stringContaining('handling a lot of messages'),
    )
    // No fallback transcription on a rate limit; the metered credit is refunded.
    expect(ctx.transcribe).not.toHaveBeenCalled()
    expect(ctx.refund).toHaveBeenCalled()
  })

  it('reads an image message and meters it as vision', async () => {
    const ctx = setup()
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'image',
      mediaId: 'media-2',
    })

    expect(result).toEqual({ action: 'reply' })
    expect(ctx.describe).toHaveBeenCalled()
    expect(ctx.consume).toHaveBeenCalledWith(ID.user, 'imageVision')
    const stored = await ctx.conversations.load(ID.user)
    expect(stored[0]).toEqual({
      role: 'user',
      content: 'a photo of a receipt',
      source: 'picture',
    })
    expect(ctx.run).toHaveBeenCalledWith(
      expect.objectContaining({ picture: 'a photo of a receipt' }),
    )
    expect(ctx.run).not.toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.anything() }),
    )
  })

  it('refuses audio without metering when transcription is unconfigured', async () => {
    const ctx = setup({ mediaAvailable: false })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'audio',
      mediaId: 'media-3',
    })

    expect(result).toEqual({ action: 'unconfigured' })
    expect(ctx.sendText).toHaveBeenCalledWith(
      FROM,
      ASSISTANT_MEDIA_UNAVAILABLE_MESSAGE,
    )
    // No credit is spent and the media is never fetched or transcribed.
    expect(ctx.consume).not.toHaveBeenCalled()
    expect(ctx.fetchMedia).not.toHaveBeenCalled()
    expect(ctx.transcribe).not.toHaveBeenCalled()
    expect(ctx.run).not.toHaveBeenCalled()
  })

  it('refuses images without metering when vision is unconfigured', async () => {
    const ctx = setup({ mediaAvailable: false })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'image',
      mediaId: 'media-4',
    })

    expect(result).toEqual({ action: 'unconfigured' })
    expect(ctx.consume).not.toHaveBeenCalled()
    expect(ctx.describe).not.toHaveBeenCalled()
  })

  it('replies clearly when media understanding fails at runtime', async () => {
    const ctx = setup()
    await verified(ctx.channelIdentities)
    // Direct audio fails (non-rate-limit), then the transcription fallback
    // reports that media understanding is unavailable.
    ctx.run.mockRejectedValueOnce(new Error('audio not understood'))
    ctx.transcribe.mockRejectedValueOnce(
      new MediaUnderstandingUnavailableError('audio'),
    )

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'audio',
      mediaId: 'media-3',
    })

    expect(result).toEqual({ action: 'unconfigured' })
    expect(ctx.sendText).toHaveBeenCalledWith(
      FROM,
      ASSISTANT_MEDIA_UNAVAILABLE_MESSAGE,
    )
  })

  it('keeps what the tools changed beside the stored reply', async () => {
    const recorded = [
      { tool: 'logActivity', id: 'h1', title: 'Treinar', kind: 'habit' },
    ]
    const ctx = setup({
      agentRun: async () => ({ text: 'Registrei.', recorded }),
    })
    await verified(ctx.channelIdentities)

    await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'treinei',
    })

    const [, assistant] = await ctx.conversations.load(ID.user)
    expect(assistant?.actions).toEqual(recorded)
  })

  it('runs two quick messages one after the other so the second sees the first', async () => {
    const seen: number[] = []
    const ctx = setup({
      agentRun: async input => {
        seen.push(input.history.length)
        await new Promise(resolve => setTimeout(resolve, 5))
        return { text: 'ok' }
      },
    })
    await verified(ctx.channelIdentities)

    await Promise.all([
      ctx.handleInboundWhatsApp({
        from: FROM,
        kind: 'text',
        text: 'passeamos',
      }),
      ctx.handleInboundWhatsApp({
        from: FROM,
        kind: 'text',
        text: 'e treinei',
      }),
    ])

    expect(seen).toEqual([0, 2])
  })

  it('answers busy without charging when an earlier turn holds the lock', async () => {
    const ctx = setup({ turnLock: { acquire: async () => null } })
    await verified(ctx.channelIdentities)

    const result = await ctx.handleInboundWhatsApp({
      from: FROM,
      kind: 'text',
      text: 'buy milk',
    })

    expect(result).toEqual({ action: 'busy' })
    expect(ctx.consume).not.toHaveBeenCalled()
    expect(ctx.sendText).toHaveBeenCalledWith(
      FROM,
      WHATSAPP_COPY.en.assistantBusy,
    )
  })
})
