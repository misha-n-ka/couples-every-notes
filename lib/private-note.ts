export type NoteVisibility = "private" | "shared"

export type NoteSchedule =
  | { kind: "all-day"; date: string }
  | { kind: "timed"; start: string; end: string; timeZone: string }

export type PrivateNote = {
  revision: number
  pairId: string | null
  id: string
  title: string
  description: string
  link: string | null
  visibility: NoteVisibility
  isSecret: boolean
  aiAllowed: boolean
  schedule: NoteSchedule | null
  canEdit: boolean
}

type NoteText = Pick<PrivateNote, "title" | "description" | "link">
type NoteValues = NoteText &
  Pick<PrivateNote, "visibility" | "isSecret" | "aiAllowed" | "schedule">
export type NoteField = keyof NoteText
export type NoteFieldCode =
  "REQUIRED" | "TOO_LONG" | "INVALID_TEXT" | "INVALID_URL"
export type NoteFields = Partial<Record<NoteField, NoteFieldCode>>
export type PrivateNoteInput = NoteValues & { operationKey: string }
export type NotePatch = Partial<NoteValues>
export type NoteView = "home" | "mine" | "secret" | "shared" | "events"

type Validated<T> = {
  value?: T
  fields?: NoteFields
  code?: "INVALID_VISIBILITY" | "INVALID_SCHEDULE"
}

export const noteLimits = { title: 120, description: 4000, link: 2048 } as const

export function validateNoteText(
  input: Record<NoteField, unknown>,
  partial = false
) {
  const fields: NoteFields = {}
  const title = typeof input.title === "string" ? input.title.trim() : ""
  const description =
    typeof input.description === "string" ? input.description.trim() : ""
  for (const [field, value] of [
    ["title", title],
    ["description", description],
  ] as const) {
    if (input[field] === undefined && (partial || field === "description"))
      continue
    if (
      typeof input[field] !== "string" ||
      value.includes("\0") ||
      !value.isWellFormed()
    ) {
      fields[field] = input[field] === undefined ? "REQUIRED" : "INVALID_TEXT"
    } else if (field === "title" && !value) {
      fields[field] = "REQUIRED"
    } else if (value.length > noteLimits[field]) {
      fields[field] = "TOO_LONG"
    }
  }

  let link: string | null = null
  if (input.link !== undefined) {
    if (
      typeof input.link !== "string" ||
      input.link.includes("\0") ||
      !input.link.isWellFormed()
    ) {
      fields.link = "INVALID_URL"
    } else {
      const text = input.link.trim()
      if (text.length > noteLimits.link) {
        fields.link = "TOO_LONG"
      } else if (text) {
        const url = URL.parse(text)
        if (
          !/^https?:\/\//i.test(text) ||
          !url?.hostname ||
          !["http:", "https:"].includes(url.protocol) ||
          url.username ||
          url.password
        ) {
          fields.link = "INVALID_URL"
        } else if (url.href.length > noteLimits.link) {
          fields.link = "TOO_LONG"
        } else {
          link = url.href
        }
      }
    }
  }

  return { fields, text: { title, description, link } }
}

export function parseDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value))
    return false
  const date = new Date(`${value}T00:00:00Z`)
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  )
}

function zoneFormatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  })
}

function localTimeAt(instant: number, formatter: Intl.DateTimeFormat) {
  const parts = Object.fromEntries(
    formatter.formatToParts(instant).map(({ type, value }) => [type, value])
  )
  const year = parts.year.padStart(4, "0")
  return `${year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`
}

export function defaultEventEnd(start: string, timeZone: string): string {
  if (!timeZone || start.length !== 16) return ""
  const formatter = zoneFormatter(timeZone)
  const instant = timestamp(start, formatter)
  if (instant === undefined) return ""
  const end = instant + 3_600_000
  const local = localTimeAt(end, formatter).slice(0, 16)
  return timestamp(local, formatter) === end ? local : ""
}

function timestamp(local: unknown, formatter: Intl.DateTimeFormat) {
  if (
    typeof local !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(local) ||
    !parseDate(local.slice(0, 10))
  ) {
    return undefined
  }

  const wallTime = Date.parse(`${local}:00Z`)
  const observations = [wallTime - 86_400_000, wallTime, wallTime + 86_400_000]
  const matching = new Set<number>()
  // Try offsets around a transition to detect skipped or repeated wall times.
  for (const observation of observations) {
    const offset =
      Date.parse(`${localTimeAt(observation, formatter)}Z`) - observation
    const instant = wallTime - offset
    if (
      Number.isFinite(instant) &&
      localTimeAt(instant, formatter) === `${local}:00`
    ) {
      matching.add(instant)
    }
  }
  if (matching.size === 1) return matching.values().next().value
}

function validateSchedule(input: unknown): NoteSchedule | null | undefined {
  if (input === null) return null
  if (!input || typeof input !== "object" || Array.isArray(input)) return
  const value = input as Record<string, unknown>
  if (value.kind === "all-day") {
    if (Object.keys(value).length === 2 && parseDate(value.date)) {
      return { kind: "all-day", date: value.date }
    }
    return
  }
  if (
    value.kind !== "timed" ||
    Object.keys(value).length !== 4 ||
    typeof value.start !== "string" ||
    typeof value.end !== "string" ||
    typeof value.timeZone !== "string" ||
    !/^[a-z][a-z\d_./+-]{0,63}$/i.test(value.timeZone)
  ) {
    return
  }
  const schedule = {
    kind: "timed",
    start: value.start,
    end: value.end,
    timeZone: value.timeZone,
  } as const
  const range = timedRange(schedule)
  if (range && range.end > range.start) {
    return schedule
  }
}

export function timedRange(value: Extract<NoteSchedule, { kind: "timed" }>) {
  try {
    const formatter = zoneFormatter(value.timeZone)
    const start = timestamp(value.start, formatter)
    const end = timestamp(value.end, formatter)
    if (start !== undefined && end !== undefined) return { start, end }
  } catch {
    return undefined
  }
}

const editableFields = [
  "title",
  "description",
  "link",
  "visibility",
  "isSecret",
  "aiAllowed",
  "schedule",
]

function validateValues(
  value: Record<string, unknown>,
  partial: boolean
): Validated<NotePatch> {
  const {
    title,
    description,
    link,
    visibility,
    isSecret,
    aiAllowed,
    schedule,
  } = value
  if (aiAllowed !== undefined && typeof aiAllowed !== "boolean") return {}
  const validated = validateNoteText(
    { title, description, link: partial && link === null ? undefined : link },
    partial
  )
  if (Object.keys(validated.fields).length) return { fields: validated.fields }
  if (
    (visibility !== undefined &&
      visibility !== "private" &&
      visibility !== "shared") ||
    (isSecret !== undefined && typeof isSecret !== "boolean") ||
    // Секретность относится только к личным заметкам; общие всегда открыты паре.
    (isSecret === true && visibility !== undefined && visibility !== "private")
  ) {
    return { code: "INVALID_VISIBILITY" }
  }

  const result: NotePatch = {}
  if (title !== undefined) result.title = validated.text.title
  if (description !== undefined) result.description = validated.text.description
  if (link !== undefined) result.link = validated.text.link
  if (visibility !== undefined) result.visibility = visibility
  if (isSecret !== undefined) result.isSecret = isSecret
  if (aiAllowed !== undefined) result.aiAllowed = aiAllowed
  if (schedule !== undefined) {
    const parsed = validateSchedule(schedule)
    if (parsed === undefined) return { code: "INVALID_SCHEDULE" }
    result.schedule = parsed
  }
  return { value: result }
}

export function validateNoteInput(input: unknown): Validated<PrivateNoteInput> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {}
  const value = input as Record<string, unknown>
  if (
    Object.keys(value).some(
      (key) => key !== "operationKey" && !editableFields.includes(key)
    )
  )
    return {}
  const validated = validateValues(value, false)
  if (!validated.value)
    return { fields: validated.fields, code: validated.code }
  const {
    title,
    description,
    link = null,
    visibility = "private",
    isSecret,
    aiAllowed = true,
    schedule = null,
  } = validated.value
  const { operationKey } = value
  if (
    title === undefined ||
    typeof operationKey !== "string" ||
    !/^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(
      operationKey
    )
  ) {
    return {}
  }
  return {
    value: {
      title,
      description: description ?? "",
      link,
      visibility,
      isSecret: isSecret ?? visibility === "private",
      aiAllowed,
      schedule,
      operationKey: operationKey.toLowerCase(),
    },
  }
}

export function validateNotePatch(input: unknown): Validated<NotePatch> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {}
  const value = input as Record<string, unknown>
  const keys = Object.keys(value)
  if (!keys.length || keys.some((key) => !editableFields.includes(key)))
    return {}
  return validateValues(value, true)
}
