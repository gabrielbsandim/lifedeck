'use client'

import { useState } from 'react'
import { Button, Card } from '@lifedeck/ui'
import type { VideoConnectionView } from '@lifedeck/application'
import type { VideoProviderName } from '@lifedeck/domain'
import { useI18n } from '@/lib/i18n/messages-provider'
import {
  useDisconnectVideo,
  useVideoConnections,
  videoConnectPath,
} from '@/lib/api/use-video-connections'
import { videoReadiness } from '@/lib/booking/host'

const linkClass =
  'border-line text-ink-700 hover:bg-bg inline-flex h-9 items-center justify-center rounded-xl border px-3 text-sm font-semibold'

type Outcome = 'connected' | 'unsupported' | 'error'

function readOutcome(): Outcome | null {
  if (typeof window === 'undefined') {
    return null
  }
  const value = new URLSearchParams(window.location.search).get('video')
  const known: readonly string[] = ['connected', 'unsupported', 'error']
  return value && known.includes(value) ? (value as Outcome) : null
}

function useProviderName() {
  const { messages } = useI18n()
  const names: Record<VideoProviderName, string> = {
    zoom: messages.booking.places['online-zoom'],
    teams: messages.booking.places['online-teams'],
    meet: 'Google Meet',
  }
  return (provider: VideoProviderName) => names[provider]
}

export function VideoNotice({
  provider,
  views,
}: {
  provider: VideoProviderName
  views: readonly VideoConnectionView[] | undefined
}) {
  const { messages } = useI18n()
  const t = messages.bookingHost.services
  const name = useProviderName()(provider)
  const readiness = videoReadiness(provider, views)
  const hint = provider === 'zoom' ? t.zoomHint : t.teamsHint
  if (readiness === 'unavailable') {
    return (
      <p className="text-ink-600 text-sm" role="status">
        {t.videoUnavailable.replace('{provider}', name)}
      </p>
    )
  }
  return (
    <div className="text-ink-600 flex flex-col gap-1 text-sm" role="status">
      {readiness === 'not-connected' && (
        <p>
          {t.videoNotConnected.replace('{provider}', name)}{' '}
          <a
            href={videoConnectPath(provider)}
            className="font-medium underline"
          >
            {t.videoConnect.replace('{provider}', name)}
          </a>
        </p>
      )}
      <p>{hint}</p>
    </div>
  )
}

export function VideoCallsCard() {
  const { messages } = useI18n()
  const t = messages.bookingHost.video
  const name = useProviderName()
  const connections = useVideoConnections()
  const disconnect = useDisconnectVideo()
  // The card renders nothing until the client query lands, so reading the URL
  // here cannot cause a hydration mismatch.
  const [outcome] = useState(readOutcome)
  const offered = (connections.data ?? []).filter(view => view.available)
  if (offered.length === 0) {
    return null
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div>
        <h3 className="font-semibold">{t.title}</h3>
        <p className="text-ink-600 text-sm">{t.hint}</p>
      </div>
      {outcome && (
        <p
          role="status"
          className={
            outcome === 'connected' ? 'text-sm' : 'text-danger text-sm'
          }
        >
          {t.outcome[outcome]}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {offered.map(view => (
          <li
            key={view.provider}
            className="flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="font-medium">{name(view.provider)}</p>
              {view.connection && (
                <p className="text-ink-500 truncate text-xs">
                  {view.connection.accountEmail
                    ? t.connectedAs.replace(
                        '{email}',
                        view.connection.accountEmail,
                      )
                    : t.connectedPlain}
                </p>
              )}
            </div>
            {view.connection ? (
              <Button
                type="button"
                variant="ghost"
                isLoading={
                  disconnect.isPending && disconnect.variables === view.provider
                }
                onClick={() => disconnect.mutate(view.provider)}
              >
                {t.disconnect}
              </Button>
            ) : (
              <a href={videoConnectPath(view.provider)} className={linkClass}>
                {t.connect}
              </a>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}
