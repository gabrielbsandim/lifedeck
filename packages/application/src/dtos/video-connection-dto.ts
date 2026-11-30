import { z } from 'zod'
import { VIDEO_PROVIDERS } from '@lifedeck/domain'

export const videoProviderSchema = z.enum(VIDEO_PROVIDERS)

export const videoConnectionViewSchema = z.object({
  provider: videoProviderSchema,
  // False when the app credentials for this provider are not configured.
  available: z.boolean(),
  connection: z
    .object({
      id: z.string().uuid(),
      accountEmail: z.string().nullable(),
      connectedAt: z.string().datetime(),
    })
    .nullable(),
})

export type VideoConnectionView = z.infer<typeof videoConnectionViewSchema>
