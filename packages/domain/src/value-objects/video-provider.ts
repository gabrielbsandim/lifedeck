export const VIDEO_PROVIDERS = ['zoom', 'teams', 'meet'] as const

export type VideoProviderName = (typeof VIDEO_PROVIDERS)[number]

export function isVideoProvider(value: string): value is VideoProviderName {
  return (VIDEO_PROVIDERS as readonly string[]).includes(value)
}
