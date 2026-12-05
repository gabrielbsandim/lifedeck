import { z } from 'zod'
import type { InAppAssistantResult, InAppMessage } from '@lifedeck/application'
import { SUPPORTED_LOCALES, isLocale, type Locale } from '@lifedeck/i18n'
import { getContainer } from '@/server/container'
import { fail, handleError, ok, readJson } from '@/server/api/respond'
import {
  checkAssistantRateLimit,
  rateLimitHeaders,
} from '@/server/api/rate-limit'
import { route } from '@/server/api/route'

// The in-app assistant chat: one turn in (text, a photo, or a voice note), the
// assistant's reply plus any action cards out. Text comes as JSON; media comes
// as multipart/form-data so the raw bytes stream straight through to the same
// agent the WhatsApp assistant uses.
const textSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  locale: z.enum(SUPPORTED_LOCALES).optional(),
})

// A voice note or photo is small; anything larger is a mistake or abuse, and
// the model would reject it anyway. Refuse before buffering the whole upload.
const MAX_MEDIA_BYTES = 12 * 1024 * 1024

function parseLocale(value: unknown): Locale | undefined {
  return typeof value === 'string' && isLocale(value) ? value : undefined
}

async function toMessage(
  userId: string,
  request: Request,
): Promise<InAppMessage> {
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.includes('multipart/form-data')) {
    const { text, locale } = textSchema.parse(await readJson(request))
    return { userId, kind: 'text', text, locale }
  }

  const form = await request.formData()
  const locale = parseLocale(form.get('locale'))
  const image = form.get('image')
  const audio = form.get('audio')
  const file =
    image instanceof File && image.size > 0
      ? { kind: 'image' as const, file: image }
      : audio instanceof File && audio.size > 0
        ? { kind: 'audio' as const, file: audio }
        : null

  if (file) {
    if (file.file.size > MAX_MEDIA_BYTES) {
      throw new z.ZodError([
        {
          code: 'too_big',
          maximum: MAX_MEDIA_BYTES,
          origin: 'file',
          inclusive: true,
          path: [file.kind],
          message: 'File is too large.',
        },
      ])
    }
    const payload = {
      data: await file.file.arrayBuffer(),
      mimeType: file.file.type || 'application/octet-stream',
    }
    return file.kind === 'image'
      ? { userId, kind: 'image', image: payload, locale }
      : { userId, kind: 'audio', audio: payload, locale }
  }

  const text = form.get('text')
  return textSchema
    .pick({ text: true })
    .transform(({ text: value }) => ({
      userId,
      kind: 'text' as const,
      text: value,
      locale,
    }))
    .parse({ text })
}

function respond(result: InAppAssistantResult): Response {
  switch (result.status) {
    case 'reply':
      return ok({ text: result.text, actions: result.actions })
    case 'denied':
      return fail(
        'ASSISTANT_LOCKED',
        'The assistant is part of a paid plan.',
        403,
      )
    case 'registration':
      return fail(
        'REGISTRATION_REQUIRED',
        'Create an account to use AI features.',
        403,
      )
    case 'quota':
      return fail('QUOTA_EXCEEDED', 'Usage limit reached for now.', 429)
    case 'busy':
      return fail('ASSISTANT_BUSY', 'Too many messages right now.', 429)
    case 'unconfigured':
      return fail(
        'ASSISTANT_UNAVAILABLE',
        'That kind of message is not supported yet.',
        422,
      )
    default:
      return fail('INTERNAL_ERROR', 'Something went wrong.', 500)
  }
}

function wantsEvents(request: Request): boolean {
  return (request.headers.get('accept') ?? '').includes('text/event-stream')
}

// The turn as a stream of events: a `progress` per tool the assistant starts,
// then one `result` carrying the status and body the plain answer would have.
// The HTTP status is already sent by then, which is why it travels in the event.
function streamTurn(message: InAppMessage): Response {
  const encoder = new TextEncoder()
  let open = true
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (!open) {
          return
        }
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        )
      }
      const answer = await getContainer()
        .handleInAppMessage(message, step => send('progress', step))
        .then(respond, handleError)
      send('result', { status: answer.status, body: await answer.json() })
      if (open) {
        controller.close()
      }
    },
    // The reader left; the turn still finishes so its reply lands in history.
    cancel() {
      open = false
    },
  })
  return new Response(body, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
    },
  })
}

export function POST(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    const rate = await checkAssistantRateLimit(`assistant:${userId}`)
    if (!rate.ok) {
      return fail('RATE_LIMITED', 'Too many requests.', 429, undefined, {
        headers: rateLimitHeaders(rate),
      })
    }
    const message = await toMessage(userId, request)
    if (wantsEvents(request)) {
      return streamTurn(message)
    }
    return respond(await getContainer().handleInAppMessage(message))
  })
}

// The thread so far, so the chat survives a reload. It is the same history the
// agent reads, shared with WhatsApp, so messages from either channel show up.
export function GET(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    return ok(await getContainer().getAssistantHistory(userId))
  })
}

// "New chat": without this a reload would bring back the thread just reset.
export function DELETE(request: Request) {
  return route(request, { auth: 'session' }, async userId => {
    await getContainer().clearAssistantHistory(userId)
    return ok({ cleared: true })
  })
}
