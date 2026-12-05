import {
  detectMessageLanguage,
  normalizePhone,
  toMessageLanguage,
  type AiOperation,
  type ChannelIdentity,
  type Entitlement,
  type MessageLanguage,
} from '@lifedeck/domain'
import {
  MediaUnderstandingUnavailableError,
  ModelRateLimitedError,
  QuotaExceededError,
  RegistrationRequiredError,
} from '@/errors/use-case-error'
import type { Clock } from '@/ports/clock'
import type { Logger } from '@/ports/logger'
import type { AgentRunner } from '@/ports/agent-runner'
import type { ChannelIdentityRepository } from '@/ports/channel-identity-repository'
import type { ConversationStore } from '@/ports/conversation-store'
import type { EntitlementService } from '@/ports/entitlement-service'
import type { MessagingChannel } from '@/ports/messaging-channel'
import type { PairingGuessLimiter } from '@/ports/pairing-guess-limiter'
import type { Transcriber } from '@/ports/transcriber'
import type { TurnLock } from '@/ports/turn-lock'
import type { UserRepository } from '@/ports/user-repository'
import type { VisionReader } from '@/ports/vision-reader'
import { storedUserTurn } from '@/shared/user-turn'
import type { WhatsappSessionWindow } from '@/ports/whatsapp-session'

export type WhatsappCopy = {
  pairLinked: string
  pairGuidance: string
  pairWrongNumber: string
  assistantLocked: string
  assistantQuota: string
  assistantGuest: string
  assistantError: string
  assistantMediaUnavailable: string
  assistantDone: string
  assistantBusy: string
}

/**
 * System replies sent over WhatsApp, in the three languages Lifedeck speaks.
 * These live here (not in the i18n presentation package) so the use case can
 * pick a language without the application layer depending on i18n. The reply
 * language is the paired user's saved locale, or the detected language of the
 * incoming message for an unknown number, falling back to English.
 */
export const WHATSAPP_COPY: Record<MessageLanguage, WhatsappCopy> = {
  en: {
    pairLinked:
      'Your WhatsApp is now linked to Lifedeck. You can start sending messages.',
    pairGuidance:
      'This number is not linked to a Lifedeck account yet. Open Lifedeck, start WhatsApp pairing, and send the code shown there.',
    pairWrongNumber:
      'This code was generated for a different WhatsApp number. Open Lifedeck and start pairing from the number you are messaging with now.',
    assistantLocked:
      'The Lifedeck assistant is part of a paid plan. Upgrade in the app to chat here.',
    assistantQuota:
      'You have reached your usage limit for now. It will free up again soon.',
    assistantGuest:
      'Create your Lifedeck account in the app to use the assistant here. It is free and keeps everything you already added.',
    assistantError:
      'Something went wrong on my side. Please try again in a moment.',
    assistantMediaUnavailable:
      'I cannot understand voice or image messages yet. Please send your request as text.',
    assistantDone: 'Done.',
    assistantBusy:
      'I am handling a lot of messages right now. Please try again in a moment.',
  },
  pt: {
    pairLinked:
      'Seu WhatsApp agora está vinculado ao Lifedeck. Você já pode enviar mensagens.',
    pairGuidance:
      'Este número ainda não está vinculado a uma conta Lifedeck. Abra o Lifedeck, inicie o pareamento do WhatsApp e envie o código exibido lá.',
    pairWrongNumber:
      'Este código foi gerado para outro número de WhatsApp. Abra o Lifedeck e inicie o pareamento a partir do número que você está usando agora.',
    assistantLocked:
      'O assistente do Lifedeck faz parte de um plano pago. Faça upgrade no app para conversar aqui.',
    assistantQuota:
      'Você atingiu seu limite de uso por enquanto. Ele será liberado novamente em breve.',
    assistantGuest:
      'Crie sua conta no Lifedeck pelo app para usar o assistente aqui. É grátis e mantém tudo o que você já adicionou.',
    assistantError:
      'Algo deu errado do meu lado. Tente novamente em instantes.',
    assistantMediaUnavailable:
      'Ainda não consigo entender mensagens de voz ou imagem. Por favor, envie seu pedido como texto.',
    assistantDone: 'Feito.',
    assistantBusy:
      'Estou recebendo muitas mensagens agora. Tente novamente em instantes.',
  },
  es: {
    pairLinked:
      'Tu WhatsApp ya está vinculado a Lifedeck. Puedes empezar a enviar mensajes.',
    pairGuidance:
      'Este número aún no está vinculado a una cuenta de Lifedeck. Abre Lifedeck, inicia el emparejamiento de WhatsApp y envía el código que aparece allí.',
    pairWrongNumber:
      'Este código se generó para otro número de WhatsApp. Abre Lifedeck e inicia el emparejamiento desde el número con el que estás escribiendo ahora.',
    assistantLocked:
      'El asistente de Lifedeck es parte de un plan de pago. Mejora tu plan en la app para chatear aquí.',
    assistantQuota:
      'Has alcanzado tu límite de uso por ahora. Se liberará de nuevo pronto.',
    assistantGuest:
      'Crea tu cuenta de Lifedeck en la app para usar el asistente aquí. Es gratis y conserva todo lo que ya añadiste.',
    assistantError:
      'Algo salió mal de mi lado. Inténtalo de nuevo en un momento.',
    assistantMediaUnavailable:
      'Todavía no puedo entender mensajes de voz o imagen. Por favor, envía tu solicitud como texto.',
    assistantDone: 'Hecho.',
    assistantBusy:
      'Estoy recibiendo muchos mensajes ahora. Inténtalo de nuevo en un momento.',
  },
  fr: {
    pairLinked:
      'Ton WhatsApp est maintenant lié à Lifedeck. Tu peux commencer à envoyer des messages.',
    pairGuidance:
      'Ce numéro n’est pas encore lié à un compte Lifedeck. Ouvre Lifedeck, lance l’association WhatsApp et envoie le code affiché.',
    pairWrongNumber:
      'Ce code a été généré pour un autre numéro WhatsApp. Ouvre Lifedeck et lance l’association depuis le numéro que tu utilises maintenant.',
    assistantLocked:
      'L’assistant Lifedeck fait partie d’un forfait payant. Passe à un forfait supérieur dans l’app pour discuter ici.',
    assistantQuota:
      'Tu as atteint ta limite d’utilisation pour le moment. Elle se libérera bientôt.',
    assistantGuest:
      'Crée ton compte Lifedeck dans l’app pour utiliser l’assistant ici. C’est gratuit et tout ce que tu as déjà ajouté est conservé.',
    assistantError:
      'Un problème est survenu de mon côté. Réessaie dans un instant.',
    assistantMediaUnavailable:
      'Je ne comprends pas encore les messages vocaux ni les images. Envoie ta demande par écrit.',
    assistantDone: 'C’est fait.',
    assistantBusy:
      'Je reçois beaucoup de messages en ce moment. Réessaie dans un instant.',
  },
  de: {
    pairLinked:
      'Dein WhatsApp ist jetzt mit Lifedeck verbunden. Du kannst jetzt Nachrichten senden.',
    pairGuidance:
      'Diese Nummer ist noch mit keinem Lifedeck-Konto verbunden. Öffne Lifedeck, starte die WhatsApp-Kopplung und sende den dort angezeigten Code.',
    pairWrongNumber:
      'Dieser Code wurde für eine andere WhatsApp-Nummer erstellt. Öffne Lifedeck und starte die Kopplung von der Nummer, mit der du gerade schreibst.',
    assistantLocked:
      'Der Lifedeck-Assistent ist Teil eines kostenpflichtigen Tarifs. Wechsle in der App den Tarif, um hier zu chatten.',
    assistantQuota:
      'Du hast dein Nutzungslimit vorerst erreicht. Es wird bald wieder freigegeben.',
    assistantGuest:
      'Erstelle dein Lifedeck-Konto in der App, um den Assistenten hier zu nutzen. Es ist kostenlos und alles, was du schon hinzugefügt hast, bleibt erhalten.',
    assistantError:
      'Bei mir ist etwas schiefgelaufen. Versuch es gleich noch einmal.',
    assistantMediaUnavailable:
      'Sprach- und Bildnachrichten verstehe ich noch nicht. Bitte schick deine Anfrage als Text.',
    assistantDone: 'Erledigt.',
    assistantBusy:
      'Ich bekomme gerade sehr viele Nachrichten. Versuch es gleich noch einmal.',
  },
  it: {
    pairLinked:
      'Il tuo WhatsApp ora è collegato a Lifedeck. Puoi iniziare a inviare messaggi.',
    pairGuidance:
      'Questo numero non è ancora collegato a un account Lifedeck. Apri Lifedeck, avvia l’abbinamento WhatsApp e invia il codice mostrato.',
    pairWrongNumber:
      'Questo codice è stato generato per un altro numero WhatsApp. Apri Lifedeck e avvia l’abbinamento dal numero con cui stai scrivendo ora.',
    assistantLocked:
      'L’assistente di Lifedeck fa parte di un piano a pagamento. Passa a un piano superiore nell’app per chattare qui.',
    assistantQuota:
      'Hai raggiunto il tuo limite di utilizzo per ora. Si libererà di nuovo a breve.',
    assistantGuest:
      'Crea il tuo account Lifedeck nell’app per usare l’assistente qui. È gratis e conserva tutto ciò che hai già aggiunto.',
    assistantError:
      'Qualcosa è andato storto da parte mia. Riprova tra un momento.',
    assistantMediaUnavailable:
      'Non riesco ancora a capire messaggi vocali o immagini. Invia la tua richiesta come testo.',
    assistantDone: 'Fatto.',
    assistantBusy:
      'Sto ricevendo molti messaggi in questo momento. Riprova tra un momento.',
  },
}

// Back-compat English aliases, still imported by callers and tests.
export const PAIR_LINKED_MESSAGE = WHATSAPP_COPY.en.pairLinked
export const PAIR_GUIDANCE_MESSAGE = WHATSAPP_COPY.en.pairGuidance
export const PAIR_WRONG_NUMBER_MESSAGE = WHATSAPP_COPY.en.pairWrongNumber
export const ASSISTANT_LOCKED_MESSAGE = WHATSAPP_COPY.en.assistantLocked
export const ASSISTANT_QUOTA_MESSAGE = WHATSAPP_COPY.en.assistantQuota
export const ASSISTANT_ERROR_MESSAGE = WHATSAPP_COPY.en.assistantError
export const ASSISTANT_MEDIA_UNAVAILABLE_MESSAGE =
  WHATSAPP_COPY.en.assistantMediaUnavailable

export type InboundWhatsappMessage =
  | { from: string; kind: 'text'; text: string }
  | { from: string; kind: 'audio'; mediaId: string }
  | { from: string; kind: 'image'; mediaId: string }
  // A tapped quick-reply button (e.g. a nudge's "Yes, reschedule"). The visible
  // title is treated as the user's words so the assistant acts on it naturally.
  | { from: string; kind: 'button'; buttonId: string; text: string }

export type InboundWhatsappAction =
  | 'reply'
  | 'linked'
  | 'guidance'
  | 'mismatch'
  | 'blocked'
  | 'denied'
  | 'registration'
  | 'quota'
  | 'unconfigured'
  | 'busy'
  | 'error'

export type InboundWhatsappResult = {
  action: InboundWhatsappAction
}

// A button tap is normalized to a text turn before the assistant runs, so the
// model-facing path only ever sees these three modalities.
type AssistMessage = Exclude<InboundWhatsappMessage, { kind: 'button' }>

type ConsumeCredits = (
  userId: string,
  operation: AiOperation,
) => Promise<unknown>

type RefundCredits = (
  userId: string,
  operation: AiOperation,
) => Promise<unknown>

const OPERATION: Record<AssistMessage['kind'], AiOperation> = {
  text: 'assistantText',
  audio: 'audioTranscription',
  image: 'imageVision',
}

// Premium users get the stronger model for non-trivial text requests. Short
// messages stay on Flash so a quick "ok" never burns a Pro-weight credit.
const PRO_WORD_THRESHOLD = 8

// Stored as the user's turn when a voice note is understood directly (no
// transcription to store). The assistant's own reply carries the acted-on
// details, so a follow-up still has the context it needs.
const VOICE_NOTE_HISTORY_TEXT = '[voice message]'

// Pull the 6-digit pairing code out of an inbound message. The app sends a
// friendly sentence ("...My code: 123456") instead of a bare code, so the user
// understands what they are sending; we still pair as long as the code is in
// there. A bare "123456" (older links, manual send) matches too.
export function extractPairingCode(text: string): string {
  return text.match(/\d{6}/)?.[0] ?? ''
}

function wantsProModel(granted: readonly string[], text: string): boolean {
  if (!granted.includes('premiumModel')) {
    return false
  }
  return text.trim().split(/\s+/).filter(Boolean).length >= PRO_WORD_THRESHOLD
}

type Dependencies = {
  channelIdentities: ChannelIdentityRepository
  users: UserRepository
  messaging: MessagingChannel
  entitlements: EntitlementService
  consumeCredits: ConsumeCredits
  refundCredits: RefundCredits
  agent: AgentRunner
  conversations: ConversationStore
  transcriber: Transcriber
  visionReader: VisionReader
  clock: Clock
  logger: Logger
  // Opens the WhatsApp 24h window so reminders can later be sent as plain text
  // (no template) while the user is in an active conversation.
  whatsappSession: WhatsappSessionWindow
  turnLock: TurnLock
  pairingGuesses: PairingGuessLimiter
}

export function makeHandleInboundWhatsApp({
  channelIdentities,
  users,
  messaging,
  entitlements,
  consumeCredits,
  refundCredits,
  agent,
  conversations,
  transcriber,
  visionReader,
  clock,
  logger,
  whatsappSession,
  turnLock,
  pairingGuesses,
}: Dependencies) {
  return async function handleInboundWhatsApp(
    message: InboundWhatsappMessage,
  ): Promise<InboundWhatsappResult> {
    const address = normalizePhone(message.from)
    const identity = await channelIdentities.findByAddress('whatsapp', address)

    if (identity?.isVerified()) {
      // Opening the 24h window here lets a later reminder reach the user as a
      // normal message. Best-effort: a session-store hiccup must not break the
      // reply the user is waiting for.
      try {
        await whatsappSession.markActive(address)
      } catch {
        // Ignore; the window is a delivery optimization, not core to the reply.
      }
      // System replies mirror the language the user wrote in, the same way the
      // assistant itself answers. For a non-text message (no words to detect)
      // we fall back to the account's saved language. A button reply carries a
      // title, but it is our own label in the user's language, so the account
      // locale is the right anchor there too.
      const locale =
        message.kind === 'text'
          ? detectMessageLanguage(message.text)
          : toMessageLanguage((await users.findById(identity.userId))?.locale)
      // A tapped button is handled as if the user typed its title, so the
      // assistant runs its normal tool loop (with the nudge already in history).
      const effective: AssistMessage =
        message.kind === 'button'
          ? { from: message.from, kind: 'text', text: message.text }
          : message
      return assist(identity.userId as string, effective, locale)
    }

    // An unknown number gets the reply in the language it wrote in.
    const locale =
      message.kind === 'text' ? detectMessageLanguage(message.text) : 'en'
    const copy = WHATSAPP_COPY[locale]

    const now = clock.now()
    const code = message.kind === 'text' ? extractPairingCode(message.text) : ''
    // Silent on purpose: a reply would tell the guesser the cap was reached.
    if (code && (await pairingGuesses.isBlocked(address))) {
      return { action: 'blocked' }
    }
    const pending = code
      ? await channelIdentities.findPendingByCode('whatsapp', code)
      : null

    if (pending && !pending.isCodeExpired(now)) {
      const pairing = WHATSAPP_COPY[await pairingLanguage(locale, pending)]
      // The code is valid, but it only links the number the user declared in
      // the app. A correct code sent from any other number is refused.
      if (!pending.matchesTarget(message.from)) {
        await pairingGuesses.recordMiss(address)
        await messaging.sendText(message.from, pairing.pairWrongNumber)
        return { action: 'mismatch' }
      }
      pending.verify(message.from, now)
      await channelIdentities.save(pending)
      await messaging.sendText(message.from, pairing.pairLinked)
      return { action: 'linked' }
    }

    if (code) {
      await pairingGuesses.recordMiss(address)
    }
    await messaging.sendText(message.from, copy.pairGuidance)
    return { action: 'guidance' }
  }

  // The pairing link pre-fills only the code, which has no words to detect, so
  // detection lands on its English default; the account knows better.
  async function pairingLanguage(
    detected: MessageLanguage,
    pending: ChannelIdentity,
  ): Promise<MessageLanguage> {
    if (detected !== 'en') {
      return detected
    }
    return toMessageLanguage((await users.findById(pending.userId))?.locale)
  }

  async function assist(
    userId: string,
    message: AssistMessage,
    locale: MessageLanguage,
  ): Promise<InboundWhatsappResult> {
    const copy = WHATSAPP_COPY[locale]
    const { entitlements: granted } = await entitlements.for(userId)
    if (!granted.includes('whatsappAssistant')) {
      await messaging.sendText(message.from, copy.assistantLocked)
      return { action: 'denied' }
    }

    // Refuse media we cannot read before metering, so an unconfigured
    // deployment never charges a credit for a transcription or vision read
    // that would fail loudly anyway.
    if (
      (message.kind === 'audio' && !transcriber.isAvailable()) ||
      (message.kind === 'image' && !visionReader.isAvailable())
    ) {
      await messaging.sendText(message.from, copy.assistantMediaUnavailable)
      return { action: 'unconfigured' }
    }

    // Taken before metering, so a message that waits out the lock and gives up
    // is never charged.
    const release = await turnLock.acquire(userId)
    if (!release) {
      await messaging.sendText(message.from, copy.assistantBusy)
      return { action: 'busy' }
    }
    try {
      return await runTurn(userId, message, copy, granted)
    } finally {
      await release()
    }
  }

  async function runTurn(
    userId: string,
    message: AssistMessage,
    copy: WhatsappCopy,
    granted: Entitlement[],
  ): Promise<InboundWhatsappResult> {
    const pro = message.kind === 'text' && wantsProModel(granted, message.text)
    const operation: AiOperation = pro
      ? 'assistantPro'
      : OPERATION[message.kind]

    // Meter before any model call so an exhausted user never spends one. The
    // credit weight follows the modality and the chosen model tier.
    try {
      await consumeCredits(userId, operation)
    } catch (error) {
      if (error instanceof RegistrationRequiredError) {
        await messaging.sendText(message.from, copy.assistantGuest)
        return { action: 'registration' }
      }
      if (error instanceof QuotaExceededError) {
        await messaging.sendText(message.from, copy.assistantQuota)
        return { action: 'quota' }
      }
      // A metering-backend failure (e.g. the quota store returning an error the
      // meter does not expect) must not escape to the webhook, which only logs
      // and never replies — that is exactly what leaves the user in silence.
      // Nothing was charged, so surface it as a normal assistant error and let
      // them retry.
      logger.error('whatsapp_metering_failed', {
        userId,
        error: error instanceof Error ? error.message : String(error),
      })
      await messaging.sendText(message.from, copy.assistantError)
      return { action: 'error' }
    }

    let reply
    let userTurn = ''
    try {
      const history = await conversations.load(userId)
      const modelTier = pro ? 'pro' : 'flash'
      if (message.kind === 'audio') {
        const media = await messaging.fetchMedia(message.mediaId)
        try {
          // Understand the voice note directly (multimodally), with the full
          // task/calendar context in the system prompt, instead of acting on a
          // lossy transcription that mishears domain words like "checkout".
          reply = await agent.run({
            userId,
            audio: media,
            history,
            model: modelTier,
            entitlements: granted,
          })
          userTurn = VOICE_NOTE_HISTORY_TEXT
        } catch (directError) {
          // A rate limit would only recur on a second call, so let it surface
          // rather than doubling the load with a fallback.
          if (directError instanceof ModelRateLimitedError) {
            throw directError
          }
          // Otherwise fall back to transcribing the same audio and running it as
          // text, so a voice note still lands if direct understanding fails.
          logger.warn('whatsapp_audio_direct_failed', {
            userId,
            error:
              directError instanceof Error
                ? directError.message
                : String(directError),
          })
          userTurn = await transcriber.transcribe(media)
          reply = await agent.run({
            userId,
            message: userTurn,
            history,
            model: modelTier,
            entitlements: granted,
          })
        }
      } else if (message.kind === 'image') {
        const media = await messaging.fetchMedia(message.mediaId)
        userTurn = await visionReader.describe(media)
        reply = await agent.run({
          userId,
          picture: userTurn,
          history,
          model: modelTier,
          entitlements: granted,
        })
      } else {
        userTurn = message.text
        reply = await agent.run({
          userId,
          message: userTurn,
          history,
          model: modelTier,
          entitlements: granted,
        })
      }
    } catch (error) {
      // The credit was metered before the model call; the call failed, so give
      // it back rather than charge for a reply the user never got.
      await refundCredits(userId, operation)
      if (error instanceof MediaUnderstandingUnavailableError) {
        await messaging.sendText(message.from, copy.assistantMediaUnavailable)
        return { action: 'unconfigured' }
      }
      // A model rate limit is transient and self-inflicted by rapid messaging;
      // tell the user to slow down instead of implying a real failure.
      if (error instanceof ModelRateLimitedError) {
        logger.warn('whatsapp_assistant_rate_limited', { userId })
        await messaging.sendText(message.from, copy.assistantBusy)
        return { action: 'error' }
      }
      // Surface the failure: without this the user sees a generic apology and
      // the cause is invisible in logs.
      logger.error('whatsapp_assistant_failed', {
        userId,
        error: error instanceof Error ? error.message : String(error),
      })
      await messaging.sendText(message.from, copy.assistantError)
      return { action: 'error' }
    }

    // What the turn actually did. Without this a reply that confirms work the
    // model never performed looks exactly like a successful one in the logs, and
    // the only evidence is the user noticing nothing changed in the app.
    logger.info('assistant_turn', {
      userId,
      kind: message.kind,
      model: pro ? 'pro' : 'flash',
      tools: (reply.toolCalls ?? []).join(','),
      promptVersion: reply.promptVersion,
      fallback: reply.fallback === true,
    })
    if (reply.unverifiedClaim) {
      logger.warn('assistant_unverified_claim', { userId, kind: message.kind })
    }

    // The model sometimes runs a tool but returns no words; sending an empty
    // body is rejected by the channel and the user gets nothing. Fall back to a
    // short acknowledgement so a completed action is always confirmed.
    const replyText = reply.text.trim() ? reply.text : copy.assistantDone
    // Persisting history must never cost the user their reply: if the store
    // fails, log it and still deliver the answer instead of letting the error
    // bubble to the webhook, which would drop the message silently.
    try {
      await conversations.append(userId, [
        storedUserTurn(userTurn, message.kind),
        { role: 'assistant', content: replyText, actions: reply.recorded },
      ])
    } catch (error) {
      logger.error('whatsapp_history_append_failed', {
        userId,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    await messaging.sendText(message.from, replyText)
    return { action: 'reply' }
  }
}
