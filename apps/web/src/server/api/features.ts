import { appConfig } from '@/server/config'

export type Feature =
  | 'v2'
  | 'calendar'
  | 'whatsapp'
  | 'billing'
  | 'proactive'
  | 'booking'

// Every flag sits behind v2. `proactive` is assistant-initiated messaging: the
// daily brief, nudges and habit check-ins.
export function isFeatureEnabled(feature: Feature): boolean {
  const { features } = appConfig()
  return features.v2 && features[feature]
}
