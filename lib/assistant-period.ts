import { parseDate, timedRange, type PrivateNote } from "./private-note.ts"

export type PeriodNote = Pick<
  PrivateNote,
  "id" | "title" | "description" | "visibility" | "schedule"
>

export type Period = { start: number; end: number }
export type PeriodEvent = { note: PeriodNote; start: number; end: number }
export type PeriodOverlap = {
  personal: PeriodNote
  shared: PeriodNote
  start: number
  end: number
}

const dayMs = 86_400_000

function nextDate(value: string) {
  const next = new Date(`${value}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  const result = next.toISOString().slice(0, 10)
  return parseDate(result) ? result : undefined
}

function calendarRange(start: string, end: string, timeZone: string) {
  const next = nextDate(end)
  if (!next) return
  const range = timedRange({
    kind: "timed",
    start: `${start}T00:00`,
    end: `${next}T00:00`,
    timeZone,
  })
  if (range) return range

  // При смене смещения полночь может пропасть или повториться. Ищем начало самой даты.
  let calendar: Intl.DateTimeFormat
  try {
    calendar = new Intl.DateTimeFormat("sv-SE", { timeZone })
  } catch {
    return
  }
  function boundary(date: string) {
    const utc = Date.parse(date)
    let low = utc - dayMs
    let high = utc + dayMs
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2)
      if (calendar.format(mid) < date) low = mid
      else high = mid
    }
    return high
  }
  const first = boundary(start)
  const exclusive = boundary(next)
  if (
    first < exclusive &&
    calendar.format(first) === start &&
    calendar.format(exclusive - 1) === end
  )
    return { start: first, end: exclusive }
}

export function resolvePeriod(
  start: string,
  end: string,
  timeZone: string
): Period | undefined {
  if (!parseDate(start) || !parseDate(end)) return
  const difference = Date.parse(end) - Date.parse(start)
  if (difference < 0 || difference >= 31 * dayMs) return
  return calendarRange(start, end, timeZone)
}

export function eventsInPeriod(
  notes: PeriodNote[],
  period: Period,
  timeZone: string
): PeriodEvent[] {
  const events: PeriodEvent[] = []
  for (const note of notes) {
    const schedule = note.schedule
    if (!schedule) continue

    const range =
      schedule.kind === "timed"
        ? timedRange(schedule)
        : calendarRange(schedule.date, schedule.date, timeZone)
    if (!range) continue

    const start = Math.max(range.start, period.start)
    const end = Math.min(range.end, period.end)
    if (start < end) events.push({ note, start, end })
  }
  return events.sort(
    (left, right) =>
      left.start - right.start || left.note.id.localeCompare(right.note.id)
  )
}

export function findOverlaps(events: PeriodEvent[]): PeriodOverlap[] {
  const overlaps: PeriodOverlap[] = []
  const byId = [...events].sort((a, b) => a.note.id.localeCompare(b.note.id))
  const personal = byId.filter((event) => event.note.visibility === "private")
  const shared = byId.filter((event) => event.note.visibility === "shared")

  // Пересечение начинается в момент старта более позднего события.
  for (const start of new Set(events.map((event) => event.start))) {
    const starting = shared.filter((event) => event.start === start)
    for (const a of personal) {
      if (a.start > start || a.end <= start) continue
      for (const b of a.start === start ? shared : starting) {
        if (b.start > start || b.end <= start) continue
        overlaps.push({
          personal: a.note,
          shared: b.note,
          start,
          end: Math.min(a.end, b.end),
        })
        if (overlaps.length === 51) return overlaps
      }
    }
  }
  return overlaps
}
