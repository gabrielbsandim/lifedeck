'use client'

import { useState } from 'react'
import { Button, Dialog, TextField } from '@lifedeck/ui'
import type {
  BookingServiceView,
  SeriesPreviewView,
} from '@lifedeck/application'
import { useI18n } from '@/lib/i18n/messages-provider'
import {
  useBookingClients,
  useCreateBookingForClient,
  useCreateBookingSeries,
  usePreviewBookingSeries,
} from '@/lib/api/use-booking'
import {
  HOST_MAX_SESSIONS,
  repeatInput,
  startInstant,
  weekdayIn,
} from '@lifedeck/client'
import { RepeatFields, SeriesDates } from '@/components/booking/repeat-fields'
import {
  CheckField,
  FormError,
  SelectField,
  errorMessage,
} from '@/components/booking/host/fields'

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

export function NewBookingDialog({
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
  const clients = useBookingClients('', open)
  const single = useCreateBookingForClient()
  const series = useCreateBookingSeries()
  const plan = usePreviewBookingSeries()
  const set = (patch: Partial<Draft>) => {
    setDraft(current => ({ ...current, ...patch }))
    setPreview(null)
  }

  const startsAt = startInstant(draft.date, draft.time, timeZone)
  const clientId = draft.clientId || clients.data?.[0]?.id || ''
  const ready = Boolean(startsAt && clientId && draft.serviceId)
  const seriesInput = () => ({
    serviceId: draft.serviceId,
    startsAt: startsAt!,
    repeat: repeatInput(startsAt!, timeZone, draft.weekdays, draft.count),
    overrideAvailability: draft.anyTime,
  })
  const failure = single.error ?? series.error ?? plan.error
  const busy = single.isPending || series.isPending || plan.isPending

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
        onClick={() => setOpen(true)}
      >
        {c.open}
      </Button>
      <Dialog open={open} onClose={close} title={c.title}>
        {done ? (
          <div className="flex flex-col gap-3">
            <p role="status">{done}</p>
            <Button onClick={close}>{c.done}</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {clients.data?.length === 0 && (
              <p className="text-ink-600 text-sm">{c.noClients}</p>
            )}
            <SelectField
              label={c.client}
              value={clientId}
              onChange={event => set({ clientId: event.target.value })}
            >
              {(clients.data ?? []).map(client => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label={c.service}
              value={draft.serviceId}
              onChange={event => set({ serviceId: event.target.value })}
            >
              {active.map(service => (
                <option key={service.id} value={service.id}>
                  {service.name ?? t.services.unnamed}
                </option>
              ))}
            </SelectField>
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label={c.date}
                type="date"
                value={draft.date}
                onChange={event => set({ date: event.target.value })}
              />
              <TextField
                label={c.time}
                type="time"
                value={draft.time}
                onChange={event => set({ time: event.target.value })}
              />
            </div>
            <CheckField
              label={c.repeat}
              checked={draft.repeat}
              onChange={repeat => set({ repeat })}
            />
            {draft.repeat && (
              <RepeatFields
                value={draft}
                onChange={set}
                max={HOST_MAX_SESSIONS}
                locale={locale}
                labels={c}
                fixedWeekday={startsAt ? weekdayIn(startsAt, timeZone) : null}
              />
            )}
            <CheckField
              label={c.anyTime}
              checked={draft.anyTime}
              onChange={anyTime => set({ anyTime })}
            />
            {preview && (
              <SeriesDates
                preview={preview}
                locale={locale}
                timeZone={timeZone}
                takenLabel={c.taken}
              />
            )}
            <FormError message={errorMessage(failure, t.failed)} />
            <div className="flex gap-2">
              {draft.repeat && !preview ? (
                <Button
                  disabled={!ready}
                  isLoading={plan.isPending}
                  onClick={() =>
                    plan.mutate(seriesInput(), { onSuccess: setPreview })
                  }
                >
                  {c.checkDates}
                </Button>
              ) : (
                <Button
                  disabled={!ready || busy}
                  isLoading={single.isPending || series.isPending}
                  onClick={book}
                >
                  {c.book}
                </Button>
              )}
              <Button variant="ghost" onClick={close}>
                {t.cancel}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  )
}
