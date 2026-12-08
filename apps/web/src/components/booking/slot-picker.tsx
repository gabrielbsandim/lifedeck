'use client'

import { type ReactNode, useMemo, useState } from 'react'
import { Skeleton, cn } from '@lifedeck/ui'
import type { BookableSlotView } from '@lifedeck/application'
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons'
import { useI18n } from '@/lib/i18n/messages-provider'
import { usePublicSlots } from '@/lib/api/use-public-booking'
import {
  type DayPeriod,
  dayParts,
  dayPeriod,
  formatDayRange,
  formatSlotDayLong,
  formatSlotTime,
  groupSlotsByDay,
  slotPage,
  timeZoneOptions,
} from '@/lib/booking/slot-days'

const WINDOW_DAYS = 7
const PERIODS: DayPeriod[] = ['morning', 'afternoon', 'evening']
const FOCUS_RING =
  'focus-visible:ring-brand-600 outline-none focus-visible:ring-2 focus-visible:ring-offset-2'

type SlotPickerProps = {
  slug: string
  serviceId: string
  timeZone: string
  onTimeZoneChange: (timeZone: string) => void
  selected: string | null
  onSelect: (slot: BookableSlotView) => void
}

export function SlotPicker({
  slug,
  serviceId,
  timeZone,
  onTimeZoneChange,
  selected,
  onSelect,
}: SlotPickerProps) {
  const { messages, locale } = useI18n()
  const t = messages.booking
  const [start] = useState(() => new Date())
  const [page, setPage] = useState(0)
  const [day, setDay] = useState<string | null>(null)
  const view = useMemo(
    () => slotPage(start, page, WINDOW_DAYS, timeZone),
    [start, page, timeZone],
  )
  const slots = usePublicSlots(slug, { serviceId, ...view.query })
  const byDay = useMemo(
    () =>
      new Map(
        groupSlotsByDay(slots.data ?? [], timeZone).map(entry => [
          entry.date,
          entry.slots,
        ]),
      ),
    [slots.data, timeZone],
  )
  const zones = useMemo(() => timeZoneOptions(timeZone), [timeZone])
  const openDates = view.dates.filter(date => byDay.has(date))
  const activeDate = day && byDay.has(day) ? day : openDates[0]
  const periods = PERIODS.map(period => ({
    period,
    slots: (byDay.get(activeDate ?? '') ?? []).filter(
      slot => dayPeriod(slot.startsAt, timeZone) === period,
    ),
  })).filter(group => group.slots.length > 0)

  function move(delta: number) {
    setPage(current => current + delta)
    setDay(null)
  }

  return (
    <div className="flex flex-col gap-5">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-ink-700 font-medium">{t.timezone}</span>
        <select
          value={timeZone}
          onChange={event => onTimeZoneChange(event.target.value)}
          className="border-line bg-surface h-11 rounded-xl border-[1.5px] px-3"
        >
          {zones.map(zone => (
            <option key={zone} value={zone}>
              {zone.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <h2 className="text-ink-700 text-sm font-medium">{t.pickDay}</h2>
            <p className="text-ink-500 text-xs">
              {formatDayRange(view.dates, locale)}
            </p>
          </div>
          <div className="flex gap-1.5">
            <PageButton
              label={t.previousDays}
              disabled={page === 0}
              onClick={() => move(-1)}
            >
              <ChevronLeftIcon size={18} />
            </PageButton>
            <PageButton label={t.nextDays} onClick={() => move(1)}>
              <ChevronRightIcon size={18} />
            </PageButton>
          </div>
        </div>

        {slots.isPending ? (
          <Skeleton className="h-[4.5rem] w-full rounded-xl" />
        ) : (
          <div
            role="tablist"
            aria-label={t.pickDay}
            className="grid grid-cols-7 gap-1.5"
          >
            {view.dates.map(date => {
              const parts = dayParts(date, locale)
              const active = date === activeDate
              return (
                <button
                  key={date}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={formatSlotDayLong(date, locale)}
                  disabled={!byDay.has(date)}
                  onClick={() => setDay(date)}
                  className={cn(
                    'flex min-w-0 flex-col items-center gap-1 rounded-xl border-[1.5px] py-2 transition-colors disabled:cursor-not-allowed disabled:border-transparent disabled:opacity-35',
                    FOCUS_RING,
                    active
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-line hover:border-brand-600',
                  )}
                >
                  <span className="text-[11px] tracking-wide uppercase opacity-80">
                    {parts.weekday}
                  </span>
                  <span className="text-lg leading-none font-semibold tabular-nums">
                    {parts.day}
                  </span>
                  <span className="text-[11px] opacity-80">{parts.month}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {slots.isSuccess && openDates.length === 0 && (
        <p className="text-ink-500 text-sm">{t.noSlots}</p>
      )}

      {activeDate && (
        <section aria-label={t.pickTime} className="flex flex-col gap-4">
          <h2 className="text-ink-700 text-sm font-medium first-letter:uppercase">
            {formatSlotDayLong(activeDate, locale)}
          </h2>
          {periods.map(group => (
            <div key={group.period} className="flex flex-col gap-2">
              <h3 className="text-ink-500 text-xs font-medium tracking-wide uppercase">
                {t.periods[group.period]}
              </h3>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {group.slots.map(slot => (
                  <button
                    key={slot.startsAt}
                    type="button"
                    aria-pressed={slot.startsAt === selected}
                    onClick={() => onSelect(slot)}
                    className={cn(
                      'h-11 rounded-xl border-[1.5px] text-sm font-medium tabular-nums transition-colors',
                      FOCUS_RING,
                      slot.startsAt === selected
                        ? 'border-brand-600 bg-brand-600 text-white'
                        : 'border-line hover:border-brand-600 hover:bg-brand-50',
                    )}
                  >
                    {formatSlotTime(slot.startsAt, locale, timeZone)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

function PageButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'border-line text-ink-700 hover:border-brand-600 disabled:hover:border-line grid size-9 place-items-center rounded-full border-[1.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-35',
        FOCUS_RING,
      )}
    >
      {children}
    </button>
  )
}
