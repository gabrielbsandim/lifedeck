// RN port of apps/web/src/components/booking/host/new-booking-dialog.tsx: book a
// client once or weekly, with the dates checked first. Keep the two in sync.
import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import type {
  BookingServiceView,
  SeriesPreviewView,
} from '@lifedeck/application'
import { Button, Dialog, Select, Switch } from '@/components/ui'
import { DateField, TimeField } from '@/components/date-time-picker'
import {
  useBookingClients,
  useCreateBookingForClient,
  useCreateBookingSeries,
  usePreviewBookingSeries,
} from '@/lib/api/use-booking'
import { formatSlotMoment } from '@/lib/booking/host'
import {
  HOST_MAX_SESSIONS,
  repeatInput,
  sessionCounts,
  startInstant,
  toggleWeekday,
  weekdayIn,
  weekdayOptions,
} from '@lifedeck/client'
import { useI18n } from '@/lib/i18n/messages-provider'
import { cn } from '@/lib/cn'

type Draft = {
  clientId: string
  serviceId: string
  date: string
  time: string
  repeat: boolean
  weekdays: number[]
  count: number
  anyTime: boolean
}

function Toggle({
  label,
  value,
  onChange,
}: {
  label: string
  value: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="flex-1 text-sm font-medium text-ink-800">{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
      />
    </View>
  )
}

export function NewBookingSheet({
  services,
  timeZone,
}: {
  services: readonly BookingServiceView[]
  timeZone: string
}) {
  const { messages, locale } = useI18n()
  const t = messages.bookingHost
  const c = t.bookings.create
  const active = services.filter(service => service.active)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>({
    clientId: '',
    serviceId: active[0]?.id ?? '',
    date: '',
    time: '10:00',
    repeat: false,
    weekdays: [],
    count: 8,
    anyTime: false,
  })
  const [preview, setPreview] = useState<SeriesPreviewView | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const clients = useBookingClients(open)
  const single = useCreateBookingForClient()
  const series = useCreateBookingSeries()
  const plan = usePreviewBookingSeries()
  const set = (patch: Partial<Draft>) => {
    setDraft(current => ({ ...current, ...patch }))
    setPreview(null)
  }

  const startsAt = startInstant(draft.date, draft.time, timeZone)
  const clientId = draft.clientId || clients.data?.[0]?.id || ''
  const fixedWeekday = startsAt ? weekdayIn(startsAt, timeZone) : null
  const ready = Boolean(startsAt && clientId && draft.serviceId)
  const failed = single.isError || series.isError || plan.isError
  const seriesInput = () => ({
    serviceId: draft.serviceId,
    startsAt: startsAt!,
    repeat: repeatInput(startsAt!, timeZone, draft.weekdays, draft.count),
    overrideAvailability: draft.anyTime,
  })

  const close = () => {
    setOpen(false)
    setPreview(null)
    setDone(null)
  }

  const book = () => {
    if (!draft.repeat) {
      single.mutate(
        {
          clientId,
          serviceId: draft.serviceId,
          startsAt: startsAt!,
          overrideAvailability: draft.anyTime,
        },
        { onSuccess: close },
      )
      return
    }
    series.mutate(
      { ...seriesInput(), clientId },
      {
        onSuccess: result =>
          setDone(
            [
              c.booked.replace('{n}', String(result.booked.length)),
              result.skipped.length > 0
                ? c.skipped.replace('{n}', String(result.skipped.length))
                : '',
            ]
              .filter(Boolean)
              .join(' '),
          ),
      },
    )
  }

  return (
    <>
      <Button
        className="self-start"
        disabled={active.length === 0}
        onPress={() => setOpen(true)}
      >
        {c.open}
      </Button>
      <Dialog open={open} onClose={close} title={c.title} variant="sheet">
        {done ? (
          <View className="gap-3">
            <Text className="text-ink-800">{done}</Text>
            <Button onPress={close}>{c.done}</Button>
          </View>
        ) : (
          <ScrollView
            className="max-h-[520px]"
            contentContainerClassName="gap-3"
            keyboardShouldPersistTaps="handled"
          >
            {clients.data?.length === 0 ? (
              <Text className="text-sm text-ink-600">{c.noClients}</Text>
            ) : null}
            <Select
              label={c.client}
              value={clientId}
              onChange={value => set({ clientId: value })}
              options={(clients.data ?? []).map(client => ({
                value: client.id,
                label: client.name,
              }))}
            />
            <Select
              label={c.service}
              value={draft.serviceId}
              onChange={value => set({ serviceId: value })}
              options={active.map(service => ({
                value: service.id,
                label: service.name ?? t.services.unnamed,
              }))}
            />
            <View className="flex-row gap-3">
              <DateField
                className="flex-1"
                label={c.date}
                value={draft.date}
                onChange={date => set({ date })}
              />
              <TimeField
                className="flex-1"
                label={c.time}
                value={draft.time}
                onChange={time => set({ time })}
              />
            </View>
            <Toggle
              label={c.repeat}
              value={draft.repeat}
              onChange={repeat => set({ repeat })}
            />
            {draft.repeat ? (
              <>
                <Text className="text-sm font-medium text-ink-700">
                  {c.weekdays}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {weekdayOptions(locale).map(day => {
                    const fixed = day.value === fixedWeekday
                    const on = fixed || draft.weekdays.includes(day.value)
                    return (
                      <Pressable
                        key={day.value}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on, disabled: fixed }}
                        disabled={fixed}
                        onPress={() =>
                          set({
                            weekdays: toggleWeekday(draft.weekdays, day.value),
                          })
                        }
                        className={cn(
                          'h-9 justify-center rounded-xl border border-line px-3',
                          on && 'border-brand-600 bg-brand-50',
                        )}
                      >
                        <Text className="text-sm text-ink-800">
                          {day.label}
                        </Text>
                      </Pressable>
                    )
                  })}
                </View>
                <Select
                  label={c.count}
                  value={String(draft.count)}
                  onChange={value => set({ count: Number(value) })}
                  options={sessionCounts(HOST_MAX_SESSIONS).map(n => ({
                    value: String(n),
                    label: String(n),
                  }))}
                />
              </>
            ) : null}
            <Toggle
              label={c.anyTime}
              value={draft.anyTime}
              onChange={anyTime => set({ anyTime })}
            />
            {preview
              ? preview.occurrences.map(item => (
                  <Text
                    key={item.startsAt}
                    className={cn(
                      'text-sm',
                      item.open ? 'text-ink-800' : 'text-ink-400 line-through',
                    )}
                  >
                    {formatSlotMoment(item.startsAt, locale, timeZone)}
                    {item.open ? '' : ` (${c.taken})`}
                  </Text>
                ))
              : null}
            {failed ? (
              <Text className="text-sm text-danger">{t.failed}</Text>
            ) : null}
            <View className="flex-row gap-2">
              {draft.repeat && !preview ? (
                <Button
                  disabled={!ready}
                  isLoading={plan.isPending}
                  onPress={() =>
                    plan.mutate(seriesInput(), { onSuccess: setPreview })
                  }
                >
                  {c.checkDates}
                </Button>
              ) : (
                <Button
                  disabled={!ready}
                  isLoading={single.isPending || series.isPending}
                  onPress={book}
                >
                  {c.book}
                </Button>
              )}
              <Button variant="ghost" onPress={close}>
                {t.cancel}
              </Button>
            </View>
          </ScrollView>
        )}
      </Dialog>
    </>
  )
}
