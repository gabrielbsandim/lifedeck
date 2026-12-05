import { generateText, type LanguageModel, type ModelMessage } from 'ai'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import {
  MediaUnderstandingUnavailableError,
  type MediaPayload,
  type Transcriber,
  type VisionReader,
} from '@lifedeck/application'
import { withModelErrors } from '@/messaging/model-errors'
import {
  MAX_MODEL_RETRIES,
  MAX_OUTPUT_TOKENS,
  MEDIA_DEADLINE_MS,
} from '@/messaging/turn-limits'

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'

const TRANSCRIBE_PROMPT =
  'You are transcribing a short voice message the user sent to a personal assistant that manages their tasks, lists, and calendar. The audio is usually in Brazilian Portuguese and often mixes in everyday English words (for example "checkout", "call", "meeting", "deadline", "reminder", "standup", "review"). Transcribe it verbatim in the language spoken, keeping those words exactly as said — do not translate them or replace them with similar-sounding names. If a short segment is unclear, prefer a common task or calendar word over an unusual proper name. Output only the transcription, with no extra commentary.'
const VISION_PROMPT =
  'Describe the attached image for an assistant. Extract any text and note anything actionable (dates, amounts, tasks). Be concise.'

function filePart(media: MediaPayload): ModelMessage {
  return {
    role: 'user',
    content: [{ type: 'file', data: media.data, mediaType: media.mimeType }],
  }
}

// Without a configured model we refuse loudly rather than feed a placeholder
// transcription to the assistant. The inbound handler turns this into a clear
// "send it as text" reply, so a missing GEMINI_API_KEY never ships silently.
class StubTranscriber implements Transcriber {
  isAvailable(): boolean {
    return false
  }

  async transcribe(): Promise<string> {
    throw new MediaUnderstandingUnavailableError('audio')
  }
}

class StubVisionReader implements VisionReader {
  isAvailable(): boolean {
    return false
  }

  async describe(): Promise<string> {
    throw new MediaUnderstandingUnavailableError('image')
  }
}

const mediaLimits = () => ({
  abortSignal: AbortSignal.timeout(MEDIA_DEADLINE_MS),
  maxOutputTokens: MAX_OUTPUT_TOKENS,
  maxRetries: MAX_MODEL_RETRIES,
})

export class GeminiTranscriber implements Transcriber {
  constructor(private readonly model: LanguageModel) {}

  isAvailable(): boolean {
    return true
  }

  async transcribe(audio: MediaPayload): Promise<string> {
    const { text } = await withModelErrors(() =>
      generateText({
        model: this.model,
        system: TRANSCRIBE_PROMPT,
        messages: [filePart(audio)],
        // Deterministic decoding: transcription should faithfully follow the
        // audio, not creatively guess an unusual name for an unclear word.
        temperature: 0,
        ...mediaLimits(),
      }),
    )
    return text
  }
}

export class GeminiVisionReader implements VisionReader {
  constructor(private readonly model: LanguageModel) {}

  isAvailable(): boolean {
    return true
  }

  async describe(image: MediaPayload): Promise<string> {
    const { text } = await withModelErrors(() =>
      generateText({
        model: this.model,
        system: VISION_PROMPT,
        messages: [filePart(image)],
        ...mediaLimits(),
      }),
    )
    return text
  }
}

export type GeminiConfig = { geminiApiKey?: string; geminiModelId?: string }

function geminiModel(config: GeminiConfig): LanguageModel | null {
  if (!config.geminiApiKey) {
    return null
  }
  const google = createGoogleGenerativeAI({ apiKey: config.geminiApiKey })
  return google(config.geminiModelId ?? DEFAULT_GEMINI_MODEL)
}

export function createTranscriber(config: GeminiConfig): Transcriber {
  const model = geminiModel(config)
  return model ? new GeminiTranscriber(model) : new StubTranscriber()
}

export function createVisionReader(config: GeminiConfig): VisionReader {
  const model = geminiModel(config)
  return model ? new GeminiVisionReader(model) : new StubVisionReader()
}
