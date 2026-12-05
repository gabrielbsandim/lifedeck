import { androidAssetLinks } from '@/lib/app-links'
import { appConfig } from '@/server/config'

export function GET(): Response {
  return Response.json(
    androidAssetLinks(appConfig().android.signingFingerprints),
    { headers: { 'cache-control': 'public, max-age=3600' } },
  )
}
