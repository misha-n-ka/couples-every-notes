"use client"

import { ru } from "date-fns/locale"
import { CalendarDays } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { formatTimeInput } from "@/lib/notes"
import {
  timedRange,
  type NoteSchedule,
  type PrivateNote,
} from "@/lib/private-note"

export type ScheduleDraft = {
  kind: "none" | "all-day" | "timed"
  date: string
  start: string
  end: string
  timeZone: string
}

export const emptySchedule: ScheduleDraft = {
  kind: "none",
  date: "",
  start: "",
  end: "",
  timeZone: "Europe/Moscow",
}

const dateLabel = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "long",
  timeZone: "UTC",
})

export function formatNoteSchedule(schedule: NoteSchedule) {
  return schedule.kind === "all-day"
    ? `${dateLabel.format(new Date(schedule.date))}, весь день`
    : `${schedule.start.replace("T", " ")} — ${schedule.end.replace("T", " ")} (${schedule.timeZone})`
}

export function NoteCardSchedule({ schedule }: { schedule: NoteSchedule }) {
  const className = "block text-sm/5 font-semibold wrap-anywhere text-primary"
  if (schedule.kind === "all-day") {
    return (
      <span className={className}>
        <time dateTime={schedule.date}>
          {dateLabel.format(new Date(schedule.date))}
        </time>
        {", весь день"}
      </span>
    )
  }

  const [startDate, startTime] = schedule.start.split("T")
  const [endDate, endTime] = schedule.end.split("T")
  return (
    <span className={className}>
      <time dateTime={schedule.start}>
        {dateLabel.format(new Date(startDate))}, {startTime}
      </time>
      {" — "}
      <time
        className={startDate === endDate ? undefined : "block"}
        dateTime={schedule.end}
      >
        {startDate !== endDate && `${dateLabel.format(new Date(endDate))}, `}
        {endTime}
      </time>
      <span className="block text-xs font-normal text-muted-foreground">
        {schedule.timeZone}
      </span>
    </span>
  )
}

function DateField({
  id,
  value,
  onChange,
  busy,
}: {
  id: string
  value: string
  onChange: (date: string) => void
  busy: boolean
}) {
  const [open, setOpen] = useState(false)
  const selected = value ? new Date(`${value}T00:00:00`) : undefined

  return (
    <Popover open={open && !busy} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={busy}
        render={
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full justify-between gap-(--space-2) bg-surface-card px-(--space-3) font-normal text-text-primary"
          />
        }
      >
        <span className="min-w-0 truncate">
          {selected ? dateLabel.format(new Date(value)) : "Выберите дату"}
        </span>
        <CalendarDays className="text-text-secondary" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-(--available-height) w-fit max-w-[calc(100dvw-0.625rem)] overflow-y-auto rounded-(--radius-card) border-border-default bg-surface-card p-0 text-text-primary shadow-card"
      >
        <PopoverTitle className="sr-only">Выбор даты</PopoverTitle>
        <Calendar
          className="p-0 [--cell-size:2.75rem] sm:p-(--space-2)"
          locale={ru}
          weekStartsOn={1}
          mode="single"
          autoFocus
          defaultMonth={selected}
          selected={selected}
          onSelect={(date) => {
            onChange(date ? calendarDate(date) : "")
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

export function NoteScheduleFields({
  value,
  onChange,
  busy,
}: {
  value: ScheduleDraft
  onChange: (value: ScheduleDraft) => void
  busy: boolean
}) {
  return (
    <fieldset className="grid min-w-0 gap-(--space-3) rounded-(--radius-card) border border-border-default p-(--space-3)">
      <legend className="px-(--space-1) text-sm font-semibold text-text-primary">
        Событие
      </legend>
      <Field className="gap-(--space-2)">
        <FieldLabel htmlFor="note-schedule-kind">Расписание</FieldLabel>
        <NativeSelect
          id="note-schedule-kind"
          value={value.kind}
          disabled={busy}
          onChange={(event) => {
            const kind = event.target.value
            if (kind === "none" || kind === "all-day" || kind === "timed") {
              onChange({ ...value, kind })
            }
          }}
        >
          <option value="none">Без расписания</option>
          <option value="all-day">Весь день</option>
          <option value="timed">Начало и окончание</option>
        </NativeSelect>
      </Field>
      {value.kind === "all-day" && (
        <Field className="gap-(--space-2)">
          <FieldLabel htmlFor="note-event-date">Дата</FieldLabel>
          <DateField
            id="note-event-date"
            busy={busy}
            value={value.date}
            onChange={(date) => onChange({ ...value, date })}
          />
        </Field>
      )}
      {value.kind === "timed" && (
        <>
          {(
            [
              ["start", "начала"],
              ["end", "окончания"],
            ] as const
          ).map(([field, label]) => {
            const [date, time = ""] = value[field].split("T")
            const id = `note-event-${field}`
            const update = (nextDate: string, nextTime: string) =>
              onChange({
                ...value,
                [field]: nextDate || nextTime ? `${nextDate}T${nextTime}` : "",
              })
            return (
              <div
                className="grid min-w-0 gap-(--space-2) sm:grid-cols-[minmax(0,1fr)_8rem]"
                key={field}
              >
                <Field className="min-w-0 gap-(--space-2)">
                  <FieldLabel htmlFor={id}>Дата {label}</FieldLabel>
                  <DateField
                    id={id}
                    value={date}
                    onChange={(next) => update(next, time)}
                    busy={busy}
                  />
                </Field>
                <Field className="gap-(--space-2)">
                  <FieldLabel htmlFor={`${id}-time`}>Время {label}</FieldLabel>
                  <Input
                    id={`${id}-time`}
                    type="text"
                    className="rounded-(--radius-control) border-border-default bg-surface-card px-(--space-3) text-text-primary tabular-nums"
                    inputMode="numeric"
                    placeholder="ЧЧ:ММ"
                    maxLength={5}
                    pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]"
                    required
                    disabled={busy}
                    value={time}
                    onChange={(event) =>
                      update(date, formatTimeInput(event.target.value))
                    }
                  />
                </Field>
              </div>
            )
          })}
          <Field className="gap-(--space-2)">
            <FieldLabel htmlFor="note-event-zone">Часовой пояс</FieldLabel>
            <Input
              id="note-event-zone"
              className="rounded-(--radius-control) border-border-default bg-surface-card px-(--space-3) text-text-primary"
              list="note-event-zones"
              required
              disabled={busy}
              value={value.timeZone}
              onChange={(event) =>
                onChange({ ...value, timeZone: event.target.value })
              }
            />
            <datalist id="note-event-zones">
              {Intl.supportedValuesOf("timeZone").map((zone) => (
                <option key={zone} value={zone} />
              ))}
              <option value="UTC" />
            </datalist>
          </Field>
        </>
      )}
    </fieldset>
  )
}

function calendarDate(date: Date) {
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
}

function occursOn(schedule: NoteSchedule | null, date: string) {
  if (!schedule) return false
  if (schedule.kind === "all-day") return schedule.date === date
  const endDate = schedule.end.slice(0, 10)
  return (
    schedule.start.slice(0, 10) <= date &&
    (date < endDate || (date === endDate && !schedule.end.endsWith("T00:00")))
  )
}

export function UpcomingEvents({
  notes,
  onOpen,
  onCalendar,
}: {
  notes: PrivateNote[]
  onOpen: (id: string, trigger: HTMLElement) => void
  onCalendar: () => void
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const events = useMemo(
    () =>
      notes
        .flatMap<{
          id: string
          title: string
          schedule: NoteSchedule
          start: number
          end: number
        }>(({ id, title, schedule, isSecret }) => {
          if (!schedule || isSecret) return []
          if (schedule.kind === "all-day") {
            const day = new Date(`${schedule.date}T00:00:00`)
            const start = day.getTime()
            const end = day.setDate(day.getDate() + 1)
            return [{ id, title, schedule, start, end }]
          }
          const range = timedRange(schedule)
          return range ? [{ id, title, schedule, ...range }] : []
        })
        .sort((a, b) => a.start - b.start),
    [notes]
  )
  const upcoming = events.filter(({ end }) => end > now).slice(0, 3)

  return (
    <aside
      aria-labelledby="upcoming"
      className="min-w-0 rounded-(--radius-card) border border-primary/25 bg-secondary p-5 shadow-card"
    >
      <h2
        id="upcoming"
        className="flex items-center gap-2 text-xl font-semibold"
      >
        <CalendarDays aria-hidden="true" className="size-5 text-primary" />
        Ближайшие события
      </h2>
      {upcoming.length ? (
        <ul className="my-3 divide-y divide-primary/20">
          {upcoming.map(({ id, title, schedule }) => (
            <li key={id} className="py-2">
              <button
                type="button"
                className="grid w-full gap-1 rounded-lg p-2 text-left hover:bg-card focus-visible:ring-2 focus-visible:ring-ring"
                onClick={(event) => onOpen(id, event.currentTarget)}
              >
                <span className="line-clamp-2 font-semibold wrap-anywhere">
                  {title}
                </span>
                <NoteCardSchedule schedule={schedule} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="notes-empty py-6 text-center text-muted-foreground">
          Ближайших событий нет
        </p>
      )}
      <Button
        variant="secondary"
        className="w-full border-primary/25 bg-card"
        onClick={onCalendar}
      >
        Открыть календарь
      </Button>
    </aside>
  )
}

export function NoteCalendar({
  notes,
  renderNotes,
}: {
  notes: PrivateNote[]
  renderNotes: (notes: PrivateNote[]) => ReactNode
}) {
  const dateParam = useSearchParams().get("date")
  const fromUrl = dateParam ? new Date(`${dateParam}T00:00:00`) : undefined
  const day =
    fromUrl && calendarDate(fromUrl) === dateParam ? fromUrl : new Date()
  const selectedDate = calendarDate(day)
  const matches = (date: string) =>
    notes.filter((note) => occursOn(note.schedule, date))
  return (
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-10">
      <div className="-mx-4 min-w-0 sm:mx-0 lg:sticky lg:top-6">
        <Calendar
          className="mx-auto max-w-full rounded-(--radius-card) border border-border-default p-(--space-1) shadow-card [--cell-radius:50%] [--cell-size:2.75rem] sm:p-(--space-3) lg:mx-0"
          locale={ru}
          weekStartsOn={1}
          mode="single"
          selected={day}
          defaultMonth={day}
          onSelect={(date) => {
            if (!date) return
            const url = new URL(window.location.href)
            url.searchParams.set("date", calendarDate(date))
            window.history.replaceState(null, "", url)
          }}
          modifiers={{
            event: (date) => matches(calendarDate(date)).length > 0,
          }}
          modifiersClassNames={{
            event:
              "font-semibold underline decoration-action-primary decoration-2 underline-offset-4",
          }}
        />
      </div>
      <section className="grid min-w-0 gap-5">
        <h2 className="border-b pb-4 text-xl font-semibold tracking-tight">
          {dateLabel.format(new Date(selectedDate))}
        </h2>
        {renderNotes(matches(selectedDate))}
      </section>
    </div>
  )
}
