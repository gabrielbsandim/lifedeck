'use client'

import { useAccountActivity } from '@/lib/api/use-account'
import { useI18n } from '@/lib/i18n/messages-provider'
import { SectionCard } from '@/components/settings/settings-ui'

export function AccountActivityCard() {
  const { messages, locale } = useI18n()
  const t = messages.settings
  const activity = useAccountActivity()
  const events = activity.data ?? []

  return (
    <SectionCard className="flex max-w-lg flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-ink-900 text-sm font-semibold">
          {t.activityTitle}
        </h3>
        <p className="text-ink-500 text-xs">{t.activityHint}</p>
      </div>
      {activity.isError && (
        <p className="text-danger text-xs">{messages.common.error}</p>
      )}
      {activity.isSuccess && events.length === 0 && (
        <p className="text-ink-500 text-sm">{t.activityEmpty}</p>
      )}
      {events.length > 0 && (
        <ul className="divide-line flex flex-col divide-y">
          {events.map(event => (
            <li
              key={event.id}
              className="flex items-baseline justify-between gap-4 py-2 text-sm"
            >
              <span className="text-ink-900">{t.activity[event.action]}</span>
              <time
                dateTime={event.occurredAt}
                className="text-ink-500 shrink-0 text-xs"
              >
                {new Date(event.occurredAt).toLocaleString(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </time>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}
