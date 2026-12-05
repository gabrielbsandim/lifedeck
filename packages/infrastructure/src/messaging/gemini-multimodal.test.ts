import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MediaUnderstandingUnavailableError } from '@lifedeck/application'

const generateText = vi.fn()
const googleModel = vi.fn()
const createGoogleGenerativeAI = vi.fn()

vi.mock('ai', async original => ({
  ...(await original<object>()),
  generateText: (options: unknown) => generateText(options),
}))
vi.mock('@ai-sdk/google', () => ({
  createGoogleGenerativeAI: (options: unknown) =>
    createGoogleGenerativeAI(options),
}))

const { createTranscriber, createVisionReader } = await import(
  '@/messaging/gemini-multimodal'
)

const media = (mimeType: string) => ({
  data: new TextEncoder().encode('bytes').buffer as ArrayBuffer,
  mimeType,
})
const CONFIGURED = { geminiApiKey: 'key' }

beforeEach(() => {
  vi.resetAllMocks()
  generateText.mockResolvedValue({ text: 'what the model read' })
  createGoogleGenerativeAI.mockReturnValue(googleModel)
  googleModel.mockImplementation((id: string) => ({ modelId: id }))
})

describe('createTranscriber', () => {
  it('sends the audio as a file and decodes without creativity', async () => {
    const transcriber = createTranscriber(CONFIGURED)
    const audio = media('audio/ogg')

    const text = await transcriber.transcribe(audio)

    expect(transcriber.isAvailable()).toBe(true)
    expect(text).toBe('what the model read')
    const options = generateText.mock.calls[0]![0]
    expect(options.model).toEqual({ modelId: 'gemini-2.5-flash' })
    expect(options.temperature).toBe(0)
    expect(options.system).toContain('Transcribe it verbatim')
    expect(options.messages).toEqual([
      {
        role: 'user',
        content: [{ type: 'file', data: audio.data, mediaType: 'audio/ogg' }],
      },
    ])
    expect(options.abortSignal).toBeInstanceOf(AbortSignal)
    expect(options.maxOutputTokens).toBeGreaterThan(0)
  })

  it('refuses loudly, instead of inventing a transcript, without a key', async () => {
    const transcriber = createTranscriber({})

    expect(transcriber.isAvailable()).toBe(false)
    await expect(transcriber.transcribe(media('audio/ogg'))).rejects.toThrow(
      MediaUnderstandingUnavailableError,
    )
    expect(generateText).not.toHaveBeenCalled()
  })
})

describe('createVisionReader', () => {
  it('describes an image with the configured model', async () => {
    const reader = createVisionReader({
      geminiApiKey: 'key',
      geminiModelId: 'gemini-2.5-pro',
    })

    const text = await reader.describe(media('image/png'))

    expect(reader.isAvailable()).toBe(true)
    expect(text).toBe('what the model read')
    const options = generateText.mock.calls[0]![0]
    expect(options.model).toEqual({ modelId: 'gemini-2.5-pro' })
    expect(options.system).toContain('Describe the attached image')
    expect(options.messages[0].content[0].mediaType).toBe('image/png')
  })

  it('refuses without a key', async () => {
    const reader = createVisionReader({})

    expect(reader.isAvailable()).toBe(false)
    await expect(reader.describe(media('image/png'))).rejects.toMatchObject({
      kind: 'image',
    })
  })
})
