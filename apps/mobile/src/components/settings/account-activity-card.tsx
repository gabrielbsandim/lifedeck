// RN port of apps/web/src/components/settings/account-activity-card.tsx.
import { Text, View } from 'react-native'
import { Card } from '@/components/ui'
import { useAccountActivity } from '@/lib/api/use-account'
import { useI18n } from '@/lib/i18n/messages-provider'

export function AccountActivityCard() {
  const { messages, locale } = useI18n()
  const t = messages.settings
  const activity = useAccountActivity()
  const events = activity.data ?? []

  return (
    <Card testID="account-activity" className="gap-3 p-4">
      <View className="gap-0.5">
        <Text className="text-ink-900 text-sm font-semibold">
          {t.activityTitle}
        </Text>
        <Text className="text-ink-500 text-xs">{t.activityHint}</Text>
      </View>
      {activity.isError ? (
        <Text className="text-danger text-xs">{messages.common.error}</Text>
      ) : null}
      {activity.isSuccess && events.length === 0 ? (
        <Text className="text-ink-500 text-sm">{t.activityEmpty}</Text>
      ) : null}
      {events.map(event => (
        <View
          key={event.id}
          className="border-line flex-row items-baseline justify-between gap-4 border-t pt-2"
        >
          <Text className="text-ink-900 flex-1 text-sm">
            {t.activity[event.action]}
          </Text>
          <Text className="text-ink-500 text-xs">
            {new Date(event.occurredAt).toLocaleString(locale)}
          </Text>
        </View>
      ))}
    </Card>
  )
}
