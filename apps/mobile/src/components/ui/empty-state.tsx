// RN rebuild of @lifedeck/ui EmptyState.
import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import { cn } from '@/lib/cn'

export type EmptyStateProps = {
  title: string
  description?: string
  icon?: ReactNode
  action?: ReactNode
  className?: string
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: EmptyStateProps) {
  return (
    <View
      className={cn(
        'items-center rounded-2xl border border-line bg-surface px-6 py-8',
        className,
      )}
    >
      {icon ? (
        <View className="mb-3 h-12 w-12 items-center justify-center rounded-2xl bg-brand-50">
          {icon}
        </View>
      ) : null}
      <Text className="text-center text-[15px] font-semibold text-ink-800">
        {title}
      </Text>
      {description ? (
        <Text className="mt-1 max-w-xs text-center text-sm text-ink-500">
          {description}
        </Text>
      ) : null}
      {action ? <View className="mt-4">{action}</View> : null}
    </View>
  )
}
