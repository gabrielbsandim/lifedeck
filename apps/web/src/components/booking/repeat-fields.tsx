'use client'

import type { SeriesPreviewView } from '@lifedeck/application'
import {
  sessionCounts,
  toggleWeekday,
  weekdayOptions,
} from '@/lib/booking/series'
import { formatSlotMoment } from '@/lib/booking/slot-days'

const SELECT_CLASS =
  'border-line text-ink-800 focus-visible:border-brand-600 bg-surface h-11 rounded-xl border-[1.5px] px-3 text-sm outline-none'

export type RepeatDraft = { weekdays: number[]; count: number }

export function RepeatFields({
  value,
  onChange,
  max,
  locale,
  labels,
  fixedWeekday,
}: {
  value: RepeatDraft
  onChange: (next: RepeatDraft) => void
  max: number
  locale: string
  labels: { weekdays: string; count: string }
  // The first session's weekday is always part of the series.
  fixedWeekday?: number | null
}) {
  return (
    <>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="text-ink-700 mb-1.5 font-medium">
          {labels.weekdays}
        </legend>
        <div className="flex flex-wrap gap-2">
          {weekdayOptions(locale).map(day => (
            <label
              key={day.value}
              className="border-line has-[:checked]:border-brand-600 flex h-9 items-center gap-1.5 rounded-xl border px-3 has-[:disabled]:opacity-70"
            >
              <input
                type="checkbox"
                className="accent-brand-600"
                checked={
                  day.value === fixedWeekday ||
                  value.weekdays.includes(day.value)
                }
                disabled={day.value === fixedWeekday}
                onChange={() =>
                  onChange({
                    ...value,
                    weekdays: toggleWeekday(value.weekdays, day.value),
                  })
                }
              />
              {day.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex min-w-0 flex-col gap-1.5 text-sm">
        <span className="text-ink-700 font-medium">{labels.count}</span>
        <select
          className={SELECT_CLASS}
          value={value.count}
          onChange={event =>
            onChange({ ...value, count: Number(event.target.value) })
          }
        >
          {sessionCounts(max).map(n => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}

export function SeriesDates({
  preview,
  locale,
  timeZone,
  takenLabel,
}: {
  preview: SeriesPreviewView
  locale: string
  timeZone: string
  takenLabel?: string
}) {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {preview.occurrences.map(item => (
        <li
          key={item.startsAt}
          className={item.open ? '' : 'text-ink-400 line-through'}
        >
          {formatSlotMoment(item.startsAt, locale, timeZone)}
          {!item.open && takenLabel && ` (${takenLabel})`}
        </li>
      ))}
    </ul>
  )
}
