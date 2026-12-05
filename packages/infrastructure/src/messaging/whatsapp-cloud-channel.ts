import type {
  InteractiveButton,
  MediaPayload,
  MessageTemplate,
  MessagingChannel,
} from '@lifedeck/application'
import { httpFetch } from '@/http/http-fetch'
import { AbracodeChannel } from '@/messaging/abracode-channel'

const GRAPH_VERSION = 'v21.0'

class NoopMessagingChannel implements MessagingChannel {
  async sendText(): Promise<void> {
    // No WhatsApp credentials configured; sends are dropped (dev/preview).
  }

  async sendTemplate(): Promise<void> {
    // No WhatsApp credentials configured; sends are dropped (dev/preview).
  }

  async sendButtons(): Promise<void> {
    // No WhatsApp credentials configured; sends are dropped (dev/preview).
  }

  async fetchMedia(): Promise<MediaPayload> {
    throw new Error('WhatsApp media fetch is not configured.')
  }
}

export class WhatsAppCloudChannel implements MessagingChannel {
  constructor(
    private readonly phoneNumberId: string,
    private readonly accessToken: string,
  ) {}

  async sendText(to: string, text: string): Promise<void> {
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${this.phoneNumberId}/messages`
    const response = await httpFetch(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { body: text },
      }),
    })
    if (!response.ok) {
      const detail = await response.text()
      throw new Error(`WhatsApp send failed (${response.status}): ${detail}`)
    }
  }

  async sendTemplate(to: string, template: MessageTemplate): Promise<void> {
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${this.phoneNumberId}/messages`
    const response = await httpFetch(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'template',
        template: {
          name: template.name,
          language: { code: template.language },
          components: [
            {
              type: 'body',
              parameters: template.params.map(text => ({ type: 'text', text })),
            },
          ],
        },
      }),
    })
    if (!response.ok) {
      const detail = await response.text()
      throw new Error(
        `WhatsApp template failed (${response.status}): ${detail}`,
      )
    }
  }

  async sendButtons(
    to: string,
    body: string,
    buttons: InteractiveButton[],
  ): Promise<void> {
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${this.phoneNumberId}/messages`
    const response = await httpFetch(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: body },
          action: {
            buttons: buttons.map(button => ({
              type: 'reply',
              reply: { id: button.id, title: button.title },
            })),
          },
        },
      }),
    })
    if (!response.ok) {
      const detail = await response.text()
      throw new Error(`WhatsApp buttons failed (${response.status}): ${detail}`)
    }
  }

  async fetchMedia(mediaId: string): Promise<MediaPayload> {
    const lookup = await httpFetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${mediaId}`,
      { headers: { authorization: `Bearer ${this.accessToken}` } },
    )
    if (!lookup.ok) {
      throw new Error(`WhatsApp media lookup failed (${lookup.status}).`)
    }
    const meta = (await lookup.json()) as { url?: string; mime_type?: string }
    if (!meta.url) {
      throw new Error('WhatsApp media response had no URL.')
    }
    const download = await httpFetch(meta.url, {
      headers: { authorization: `Bearer ${this.accessToken}` },
    })
    if (!download.ok) {
      throw new Error(`WhatsApp media download failed (${download.status}).`)
    }
    return {
      data: await download.arrayBuffer(),
      mimeType: meta.mime_type ?? 'application/octet-stream',
    }
  }
}

export type WhatsappConfig = {
  abracode: {
    apiKey?: string
    from?: string
    baseUrl?: string
    phoneNumberId?: string
  }
  cloud: { phoneNumberId?: string; accessToken?: string }
}

export function createMessagingChannel(
  config: WhatsappConfig,
): MessagingChannel {
  const { apiKey, from, baseUrl } = config.abracode
  if (apiKey && from) {
    return new AbracodeChannel({
      apiKey,
      from,
      baseUrl,
      phoneNumberId: config.abracode.phoneNumberId,
    })
  }
  const { phoneNumberId, accessToken } = config.cloud
  if (!phoneNumberId || !accessToken) {
    return new NoopMessagingChannel()
  }
  return new WhatsAppCloudChannel(phoneNumberId, accessToken)
}
