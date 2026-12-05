export type UpstashConfig = { url?: string; token?: string }

export type UpstashEndpoint = { url: string; token: string }

export function upstashEndpoint(config: UpstashConfig): UpstashEndpoint | null {
  if (!config.url || !config.token) {
    return null
  }
  return { url: config.url.replace(/\/$/, ''), token: config.token }
}
