"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react"
import { flushSync } from "react-dom"
import {
  CalendarDays,
  CirclePlus,
  Home,
  Link,
  LockKeyhole,
  NotebookPen,
  Pencil,
  Users,
  X,
} from "lucide-react"
import { cn } from "cn"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import {
  noteLimits,
  validateNoteText,
  type NoteField,
  type NoteFields,
  type NoteSchedule,
  type PrivateNote,
} from "@/lib/private-note"
import { AccountMenu } from "./account-menu"
import { AccountPanel, sessionChannel, type AccountStep } from "./account-panel"
import Loading from "./loading"
import {
  emptySchedule,
  formatNoteSchedule,
  NoteCalendar,
  NoteScheduleFields,
  type ScheduleDraft,
} from "./note-events"
import { PairControls, type PairStatus } from "./pair-controls"

type Section = "home" | "mine" | "shared" | "events"
const sections = [
  { id: "home", label: "Главная", Icon: Home },
  { id: "mine", label: "Заметки", Icon: NotebookPen },
  { id: "events", label: "События", Icon: CalendarDays },
] as const

function NoteBadge({
  visibility,
  isSecret,
}: Pick<PrivateNote, "visibility" | "isSecret">) {
  const Icon = isSecret
    ? LockKeyhole
    : visibility === "private"
      ? NotebookPen
      : Users
  const label = isSecret
    ? "Секретная"
    : visibility === "shared"
      ? "Общая"
      : visibility === "partner"
        ? "Видно партнёру"
        : "Личная"
  const colors = isSecret
    ? "bg-text-primary text-surface-app"
    : visibility === "shared"
      ? "bg-action-primary text-text-on-primary"
      : visibility === "partner"
        ? "border-foreground bg-accent text-accent-foreground"
        : "border-action-primary bg-surface-card text-text-primary"
  return (
    <Badge
      variant="outline"
      className={cn("rounded-[var(--radius-pill)] font-semibold", colors)}
    >
      <Icon aria-hidden="true" /> {label}
    </Badge>
  )
}

function NoteCard({
  note,
  onOpen,
  onEdit,
  cardRef,
}: {
  note: PrivateNote
  onOpen: (trigger: HTMLElement) => void
  onEdit: (trigger: HTMLElement) => void
  cardRef?: Ref<HTMLButtonElement>
}) {
  return (
    <Card
      interactive
      className="relative min-w-0 border-0 bg-lavender shadow-none"
    >
      <CardHeader className="flex flex-1 flex-col gap-3">
        <div className="grid size-10 place-items-center rounded-2xl bg-card/70 text-primary">
          <NotebookPen className="size-5" />
        </div>
        <CardTitle className="line-clamp-2 text-xl/6 font-semibold wrap-anywhere">
          {note.title}
        </CardTitle>
        <CardDescription className="line-clamp-3 text-base wrap-anywhere">
          {note.description}
        </CardDescription>
        {note.schedule && (
          <p className="text-sm wrap-anywhere text-muted-foreground">
            {formatNoteSchedule(note.schedule)}
          </p>
        )}
        <div className="mt-auto flex self-end">
          <NoteBadge visibility={note.visibility} isSecret={note.isSecret} />
        </div>
      </CardHeader>
      <button
        ref={cardRef}
        type="button"
        data-slot="note-open"
        aria-label={`Открыть заметку «${note.title}»`}
        className="absolute inset-0 rounded-[var(--radius-card)] focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset"
        onClick={(event) => onOpen(event.currentTarget)}
      />
      {note.canEdit && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="absolute top-(--space-3) right-(--space-3) size-11 bg-surface-card"
          aria-label={`Редактировать заметку «${note.title}»`}
          title="Редактировать заметку"
          onClick={(event) => onEdit(event.currentTarget)}
        >
          <Pencil aria-hidden="true" />
        </Button>
      )}
    </Card>
  )
}

function NoteDetailsDialog({
  id,
  session,
  onClose,
  onSchedule,
}: {
  id: string
  session: ReadSession
  onClose: () => void
  onSchedule: (note: PrivateNote) => void
}) {
  const [attempt, setAttempt] = useState(0)
  const result = useNoteRead<{ note: PrivateNote }>(
    `/api/notes/${encodeURIComponent(id)}`,
    session,
    attempt
  )
  const note = result?.state === "ready" ? result.value.note : undefined
  const link = note
    ? validateNoteText({ ...note, link: note.link ?? undefined }).text.link
    : null
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="phase-two-controls max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[560px]"
      >
        <DialogHeader>
          <DialogTitle className="text-xl/6 font-semibold wrap-anywhere">
            {note?.title ??
              (result?.state === "missing"
                ? "Запись недоступна"
                : result?.state === "failed"
                  ? "Сервер недоступен"
                  : "Загружаем данные…")}
          </DialogTitle>
          <DialogDescription>
            {note ? (
              <NoteBadge
                visibility={note.visibility}
                isSecret={note.isSecret}
              />
            ) : result?.state === "failed" ? (
              "Проверьте подключение к интернету и обновите данные"
            ) : (
              <span className="sr-only">Личная заметка</span>
            )}
          </DialogDescription>
        </DialogHeader>
        <p aria-live="polite" className="sr-only">
          {attempt > 0 &&
            (result?.state === "ready"
              ? "Данные обновлены"
              : result?.state === "failed"
                ? "Не удалось обновить данные. Попробуйте ещё раз"
                : result?.state === "missing"
                  ? "Запись недоступна"
                  : "Обновляем…")}
        </p>
        {note && (
          <p className="text-base wrap-anywhere whitespace-pre-wrap">
            {note.description}
          </p>
        )}
        {note?.schedule && (
          <p className="flex items-start gap-2 text-sm wrap-anywhere text-muted-foreground">
            <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
            {formatNoteSchedule(note.schedule)}
          </p>
        )}
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 text-base text-primary underline"
          >
            <Link className="size-4" /> Открыть ссылку
          </a>
        )}
        <DialogFooter>
          {note?.canEdit && (
            <Button onClick={() => onSchedule(note)}>
              {note.schedule ? "Изменить расписание" : "Сделать событием"}
            </Button>
          )}
          {result?.state === "failed" && (
            <Button onClick={() => setAttempt((value) => value + 1)}>
              Обновить
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            {note ? "Закрыть" : "Вернуться к заметкам"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const noteLabels = {
  title: "Название",
  description: "Описание",
  link: "Ссылка (необязательно)",
}

function fieldMessage(field: NoteField, errors: NoteFields) {
  const code = errors[field]
  if (code === "REQUIRED")
    return field === "title"
      ? "Добавьте название заметки"
      : "Добавьте описание заметки"
  if (code === "TOO_LONG") return `Допустимо до ${noteLimits[field]} символов`
  if (code === "INVALID_URL")
    return "Введите ссылку, которая начинается с https:// или http://"
  if (code === "INVALID_TEXT") return "Удалите недопустимые символы"
}

function NoteWarningContent({ children }: { children: ReactNode }) {
  return (
    <DialogContent
      role="alertdialog"
      showCloseButton={false}
      backdropProps={{ forceRender: true }}
      className="phase-two-controls flex max-h-[calc(100dvh-2rem)] w-max flex-col gap-0 overflow-hidden rounded-[var(--radius-card)] p-0 sm:max-w-lg"
    >
      <div className="grid min-h-0 min-w-0 gap-(--space-4) overflow-y-auto overscroll-contain p-(--space-6)">
        {children}
      </div>
    </DialogContent>
  )
}

function NoteWarningActions({ children }: { children: ReactNode }) {
  return (
    <DialogFooter className="grid auto-rows-fr gap-(--space-2) sm:grid-cols-2 [&>button]:h-full [&>button]:min-h-11 [&>button]:items-center [&>button]:justify-center [&>button]:py-(--space-2) [&>button]:text-center [&>button]:text-base [&>button]:leading-normal [&>button]:font-semibold [&>button]:whitespace-normal">
      {children}
    </DialogFooter>
  )
}

function AddNoteDialog({
  note,
  createShared,
  scheduleEnabled,
  canShare,
  session,
  paused,
  confirmSave,
  returnFocus,
  onClose,
  onSaved,
}: {
  note: PrivateNote | null
  createShared: boolean
  scheduleEnabled: boolean
  canShare: boolean
  session: ReadSession
  paused: boolean
  confirmSave: () => Promise<boolean>
  returnFocus: () => HTMLElement | null
  onClose: () => void
  onSaved: (note: PrivateNote) => void
}) {
  const initialValues = {
    title: note?.title ?? "",
    description: note?.description ?? "",
    link: note?.link ?? "",
  }
  const initialSchedule: ScheduleDraft = note?.schedule
    ? { ...emptySchedule, ...note.schedule }
    : { ...emptySchedule, kind: scheduleEnabled ? "all-day" : "none" }
  const isShared = note ? note.visibility === "shared" : createShared
  const [values, setValues] = useState(initialValues)
  const [isSecret, setSecret] = useState(note?.isSecret ?? false)
  const [isPartnerVisible, setPartnerVisible] = useState(
    note?.visibility === "partner"
  )
  const [schedule, setSchedule] = useState<ScheduleDraft>(initialSchedule)
  const [errors, setErrors] = useState<NoteFields>({})
  const [failure, setFailure] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [confirmAccess, setConfirmAccess] = useState(false)
  const [connectionLost, setConnectionLost] = useState(false)
  const pending = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const focusField = useRef<NoteField | undefined>(undefined)
  const operation = useRef<{ signature: string; key: string }>(null)
  const visibility = isShared
    ? "shared"
    : isPartnerVisible && !isSecret
      ? "partner"
      : "private"
  const showSchedule = scheduleEnabled || Boolean(note?.schedule)
  const failureMessage =
    failure === "INVALID_SCHEDULE"
      ? "Проверьте даты, время начала и окончания и часовой пояс."
      : failure === "PAIR_REQUIRED"
        ? "Общее пространство сейчас недоступно."
        : "Попробуйте сохранить ещё раз."

  const setDialog = useCallback((popup: HTMLDivElement | null) => {
    const viewport = window.visualViewport
    if (!viewport || !popup) return
    const resize = () => {
      popup.style.setProperty("--note-viewport-height", `${viewport.height}px`)
      popup.style.setProperty("--note-viewport-top", `${viewport.offsetTop}px`)
    }
    resize()
    viewport.addEventListener("resize", resize)
    viewport.addEventListener("scroll", resize)
    return () => {
      viewport.removeEventListener("resize", resize)
      viewport.removeEventListener("scroll", resize)
    }
  }, [])

  useEffect(() => {
    if (focusField.current) {
      form.current
        ?.querySelector<HTMLElement>(`#note-${focusField.current}`)
        ?.focus()
      focusField.current = undefined
    }
  }, [errors])

  function showErrors(next: NoteFields) {
    focusField.current = (["title", "description", "link"] as const).find(
      (field) => next[field]
    )
    setErrors(next)
  }

  function requestClose() {
    if (pending.current) return
    const changed =
      JSON.stringify(values) !== JSON.stringify(initialValues) ||
      JSON.stringify(schedule) !== JSON.stringify(initialSchedule) ||
      isSecret !== (note?.isSecret ?? false) ||
      isPartnerVisible !== (note?.visibility === "partner")
    if (changed) setConfirmDiscard(true)
    else onClose()
  }

  async function save(accessConfirmed = false) {
    if (pending.current) return
    const { fields, text } = validateNoteText(values)
    showErrors(fields)
    setFailure(undefined)
    setConnectionLost(false)
    if (Object.keys(fields).length) return

    if (
      !accessConfirmed &&
      visibility === "partner" &&
      note?.visibility !== "partner"
    ) {
      setConfirmAccess(true)
      return
    }
    let savedSchedule: NoteSchedule | null = null
    if (schedule.kind === "all-day") {
      savedSchedule = { kind: "all-day", date: schedule.date }
    } else if (schedule.kind === "timed") {
      savedSchedule = {
        kind: "timed",
        start: schedule.start,
        end: schedule.end,
        timeZone: schedule.timeZone.trim(),
      }
    }
    const noteInput = {
      ...text,
      link: text.link ?? "",
      visibility,
      isSecret,
      schedule: savedSchedule,
    }
    const signature = JSON.stringify(noteInput)
    if (!note && operation.current?.signature !== signature) {
      operation.current = { signature, key: crypto.randomUUID() }
    }
    pending.current = true
    setBusy(true)
    const generation = session.getGeneration()
    try {
      const response = await fetch(
        note ? `/api/notes/${encodeURIComponent(note.id)}` : "/api/notes",
        {
          method: note ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Session-View": session.view,
          },
          body: JSON.stringify({
            ...noteInput,
            operationKey: note ? undefined : operation.current?.key,
          }),
          cache: "no-store",
        }
      )
      const payload: {
        note?: PrivateNote
        fields?: NoteFields
        code?: string
      } = await response.json()
      if (session.getGeneration() !== generation) {
        setFailure("NOTE_CREATE_FAILED")
        return
      }
      const receivedView = response.headers.get("X-Session-View")
      if (
        response.status === 401 ||
        payload.code === "SESSION_CHANGED" ||
        (receivedView && receivedView !== session.view)
      ) {
        session.onMismatch()
        return
      }
      if (
        (response.status === 200 || response.status === 201) &&
        payload.note &&
        receivedView === session.view
      ) {
        if (await confirmSave()) onSaved(payload.note)
        else setFailure("NOTE_CREATE_FAILED")
      } else if (payload.fields) {
        showErrors(payload.fields)
      } else {
        setFailure(payload.code ?? "NOTE_CREATE_FAILED")
      }
    } catch {
      setFailure("NOTE_CREATE_FAILED")
      setConnectionLost(true)
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  if (paused) return null

  return (
    <Dialog
      open
      disablePointerDismissal={confirmAccess || confirmDiscard}
      onOpenChange={(open) => {
        if (!open && !confirmAccess && !confirmDiscard) requestClose()
      }}
    >
      <DialogContent
        ref={setDialog}
        showCloseButton={false}
        finalFocus={returnFocus}
        className="phase-two-controls note-compose flex max-w-full flex-col gap-4 overflow-hidden rounded-none p-4 sm:max-h-[calc(100dvh-2rem)] sm:max-w-[560px] sm:rounded-3xl sm:p-6"
      >
        <DialogHeader>
          <DialogTitle className="text-xl/6 font-semibold">
            {note
              ? scheduleEnabled
                ? "Расписание события"
                : "Редактировать заметку"
              : scheduleEnabled
                ? "Новое событие"
                : "Новая заметка"}
          </DialogTitle>
          <DialogDescription>
            <NoteBadge visibility={visibility} isSecret={isSecret} />
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          ref={form}
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
          className="flex min-h-0 flex-1 flex-col gap-4"
        >
          <div className="-m-1 grid min-h-0 gap-4 overflow-y-auto p-1">
            {Object.values(errors).some(Boolean) && (
              <p role="alert" className="text-destructive">
                Проверьте поля с ошибками
              </p>
            )}
            {(["title", "description", "link"] as const).map((field) => {
              const error = fieldMessage(field, errors)
              const Control = field === "description" ? Textarea : Input
              return (
                <Field key={field} className="gap-2">
                  <FieldLabel htmlFor={`note-${field}`}>
                    {noteLabels[field]}
                  </FieldLabel>
                  <Control
                    id={`note-${field}`}
                    required={field !== "link"}
                    readOnly={busy}
                    className={
                      field === "description"
                        ? "max-h-48 overflow-y-auto"
                        : undefined
                    }
                    inputMode={field === "link" ? "url" : undefined}
                    value={values[field]}
                    onChange={(event) => {
                      setValues({ ...values, [field]: event.target.value })
                      if (errors[field])
                        setErrors({ ...errors, [field]: undefined })
                    }}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? `note-${field}-error` : undefined}
                  />
                  {error && (
                    <FieldError id={`note-${field}-error`}>{error}</FieldError>
                  )}
                </Field>
              )
            })}
            {!isShared && (
              <Field className="gap-2">
                <FieldLabel htmlFor="note-type">Тип заметки</FieldLabel>
                <NativeSelect
                  id="note-type"
                  value={isSecret ? "secret" : "personal"}
                  disabled={busy}
                  onChange={(event) => {
                    const secret = event.target.value === "secret"
                    setSecret(secret)
                    if (secret) setPartnerVisible(false)
                  }}
                >
                  <option value="personal">Личная</option>
                  <option value="secret">Секретная</option>
                </NativeSelect>
                {!isSecret && (canShare || isPartnerVisible) && (
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={isPartnerVisible}
                      disabled={busy}
                      onChange={(event) =>
                        setPartnerVisible(event.target.checked)
                      }
                    />
                    Разрешить партнёру просмотр
                  </label>
                )}
              </Field>
            )}
            {showSchedule && (
              <NoteScheduleFields
                value={schedule}
                onChange={setSchedule}
                busy={busy}
              />
            )}
          </div>
          <DialogFooter className="shrink-0">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={requestClose}
            >
              Отмена
            </Button>
            <Button type="submit" disabled={busy} focusableWhenDisabled>
              {busy ? "Сохраняем заметку…" : "Сохранить заметку"}
            </Button>
          </DialogFooter>
        </form>
        {failure && (
          <div
            data-slot="note-save-toast"
            className="absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-10 ml-auto flex max-w-sm items-start gap-2 rounded-2xl border bg-popover p-3 text-popover-foreground shadow-lg sm:top-6 sm:right-6"
          >
            <p role="alert" className="flex-1 text-sm/5 wrap-anywhere">
              <strong className="text-destructive">
                Не удалось сохранить заметку.
              </strong>
              {connectionLost && " Проверьте подключение."} {failureMessage}{" "}
              Код: {failure}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0"
              aria-label="Закрыть уведомление"
              onClick={() => {
                form.current
                  ?.querySelector<HTMLButtonElement>('button[type="submit"]')
                  ?.focus()
                setFailure(undefined)
              }}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        )}
      </DialogContent>
      <Dialog open={confirmAccess} onOpenChange={setConfirmAccess}>
        <NoteWarningContent>
          <DialogHeader>
            <DialogTitle className="text-xl/6 font-semibold">
              Разрешить просмотр партнёру?
            </DialogTitle>
            <DialogDescription>
              Партнёр сможет открыть эту заметку и увидеть её на «Главной».
            </DialogDescription>
          </DialogHeader>
          <NoteWarningActions>
            <DialogClose render={<Button variant="outline" />}>
              Продолжить редактирование
            </DialogClose>
            <DialogClose render={<Button />} onClick={() => void save(true)}>
              Разрешить просмотр
            </DialogClose>
          </NoteWarningActions>
        </NoteWarningContent>
      </Dialog>
      <Dialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <NoteWarningContent>
          <DialogHeader>
            <DialogTitle className="text-xl/6 font-semibold">
              Закрыть заметку без сохранения?
            </DialogTitle>
            <DialogDescription>
              Введённые изменения будут потеряны.
            </DialogDescription>
          </DialogHeader>
          <NoteWarningActions>
            <DialogClose render={<Button variant="outline" />}>
              Продолжить редактирование
            </DialogClose>
            <Button variant="destructive" onClick={onClose}>
              Закрыть без сохранения
            </Button>
          </NoteWarningActions>
        </NoteWarningContent>
      </Dialog>
    </Dialog>
  )
}

function AddNoteButton({
  onAdd,
  label = "Добавить заметку",
}: {
  onAdd: (trigger: HTMLElement) => void
  label?: string
}) {
  return (
    <Button onClick={(event) => onAdd(event.currentTarget)}>
      <CirclePlus aria-hidden="true" /> {label}
    </Button>
  )
}

type ReadSession = {
  view: string
  getGeneration: () => number
  onMismatch: () => void
}

type ReadResult<T> =
  { state: "ready"; value: T } | { state: "missing" | "failed" }

function useNoteRead<T>(
  path: string,
  { view, getGeneration, onMismatch }: ReadSession,
  attempt = 0,
  keepPrevious = false
) {
  const [response, setResponse] = useState<{
    attempt: number
    result: ReadResult<T>
  }>()
  useEffect(() => {
    const controller = new AbortController()
    const generation = getGeneration()
    const isCurrent = () =>
      !controller.signal.aborted && getGeneration() === generation
    const setResult = (result: ReadResult<T>) =>
      setResponse({ attempt, result })
    async function load() {
      try {
        const response = await fetch(path, {
          cache: "no-store",
          signal: controller.signal,
        })
        const receivedView = response.headers.get("X-Session-View")
        if (!isCurrent()) return
        if (
          response.status === 401 ||
          (receivedView && receivedView !== view)
        ) {
          onMismatch()
          return
        }
        if (response.status === 404 && receivedView === view) {
          setResult({ state: "missing" })
          return
        }
        if (!response.ok || receivedView !== view)
          throw new Error("NOTES_UNAVAILABLE")
        const value: T = await response.json()
        if (isCurrent()) setResult({ state: "ready", value })
      } catch {
        if (isCurrent()) setResult({ state: "failed" })
      }
    }
    void load()
    return () => controller.abort()
  }, [path, view, getGeneration, onMismatch, attempt])
  return keepPrevious || response?.attempt === attempt
    ? response?.result
    : undefined
}

function Unavailable({
  retrying,
  onRetry,
}: {
  retrying: boolean
  onRetry: () => void
}) {
  return (
    <Empty className="phase-two-controls border px-4 sm:px-12">
      <EmptyHeader>
        <EmptyTitle>
          {retrying ? "Загружаем данные…" : "Сервер недоступен"}
        </EmptyTitle>
        {!retrying && (
          <EmptyDescription>
            Проверьте подключение к интернету и обновите данные
          </EmptyDescription>
        )}
      </EmptyHeader>
      <Button disabled={retrying} onClick={onRetry}>
        {retrying ? "Обновляем…" : "Обновить"}
      </Button>
    </Empty>
  )
}

function NotesView({
  section,
  session,
  onAdd,
  onEdit,
  selected,
  onSelect,
  focusNoteId,
  onNoteFocused,
  pairStatus,
  onPairChange,
  onSectionChange,
  retrying,
  onRetry,
  onLoaded,
}: {
  section: Section
  session: ReadSession
  onAdd: (trigger: HTMLElement) => void
  onEdit: (
    note: PrivateNote,
    schedule: boolean,
    trigger: HTMLElement | null
  ) => void
  selected: string | null
  onSelect: (id: string | null) => void
  focusNoteId: string | null
  onNoteFocused: () => void
  pairStatus?: PairStatus
  onPairChange: () => void
  onSectionChange: (section: Section) => void
  retrying: boolean
  onRetry: () => void
  onLoaded: (success: boolean) => void
}) {
  const result = useNoteRead<{ notes: PrivateNote[] }>(
    `/api/notes?view=${section}`,
    session
  )
  const heading = useRef<HTMLHeadingElement>(null)
  const cardTrigger = useRef<HTMLElement | null>(null)
  const focusCard = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (result) onLoaded(result.state === "ready")
  }, [result, onLoaded])

  useEffect(() => {
    if (!focusNoteId || !focusCard.current) return
    focusCard.current.focus()
    onNoteFocused()
  }, [result, focusNoteId, onNoteFocused])

  function closeDetails() {
    onSelect(null)
    requestAnimationFrame(() => {
      const card = cardTrigger.current
      if (card?.isConnected) card.focus()
      else heading.current?.focus()
    })
  }

  function cards(notes: PrivateNote[], empty: string) {
    if (!notes.length) {
      return (
        <p className="rounded-2xl border bg-card p-4 text-muted-foreground">
          {empty}
        </p>
      )
    }
    return (
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {notes.map((note) => (
          <NoteCard
            key={note.id}
            note={note}
            cardRef={note.id === focusNoteId ? focusCard : undefined}
            onOpen={(trigger) => {
              cardTrigger.current = trigger
              onSelect(note.id)
            }}
            onEdit={(trigger) => onEdit(note, false, trigger)}
          />
        ))}
      </div>
    )
  }

  const titles: Record<Section, string> = {
    home: "Главная",
    mine: "Моё",
    shared: "Общее",
    events: "События",
  }
  const notes = result?.state === "ready" ? result.value.notes : undefined
  const canAddInHeader =
    section === "home" ||
    section === "events" ||
    (section === "mine" && !!notes?.length) ||
    (section === "shared" && !!pairStatus?.pair)

  return (
    <>
      {(section === "mine" || section === "shared") && (
        <div
          role="group"
          aria-label="Пространства заметок"
          className="flex flex-wrap gap-2"
        >
          {(["mine", "shared"] as const).map((workspace) => (
            <Button
              key={workspace}
              variant={section === workspace ? "secondary" : "ghost"}
              aria-current={section === workspace ? "page" : undefined}
              onClick={() => onSectionChange(workspace)}
            >
              {titles[workspace]}
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-[1.75rem]/9 font-semibold"
        >
          {titles[section]}
        </h1>
        {canAddInHeader && (
          <AddNoteButton
            onAdd={onAdd}
            label={section === "events" ? "Добавить событие" : undefined}
          />
        )}
      </div>
      {section === "shared" && pairStatus && (
        <PairControls
          status={pairStatus}
          sessionView={session.view}
          onChange={onPairChange}
          onMismatch={session.onMismatch}
        />
      )}
      {!notes ? (
        !result && !retrying ? (
          <Loading />
        ) : (
          <Unavailable retrying={retrying} onRetry={onRetry} />
        )
      ) : section === "home" ? (
        <>
          <section aria-labelledby="home-personal" className="grid gap-3">
            <h2
              id="home-personal"
              className="flex items-center gap-2 text-xl font-semibold"
            >
              <NotebookPen className="size-5 text-primary" aria-hidden="true" />
              Личные заметки
            </h2>
            {cards(
              notes.filter(
                (note) => note.visibility !== "shared" && !note.isSecret
              ),
              "Личных заметок пока нет"
            )}
          </section>
          <section
            aria-labelledby="home-shared"
            className="grid gap-3 border-t pt-6"
          >
            <h2
              id="home-shared"
              className="flex items-center gap-2 text-xl font-semibold"
            >
              <Users className="size-5 text-primary" aria-hidden="true" />
              Общие заметки
            </h2>
            {cards(
              notes.filter((note) => note.visibility === "shared"),
              "Общих заметок пока нет"
            )}
            {!pairStatus?.pair && (
              <Button
                variant="link"
                className="justify-self-start"
                onClick={() => onSectionChange("shared")}
              >
                Открыть общее пространство
              </Button>
            )}
          </section>
        </>
      ) : section === "events" ? (
        <NoteCalendar
          notes={notes}
          renderNotes={(events) => cards(events, "На этот день событий нет")}
        />
      ) : section === "mine" && !notes.length ? (
        <Empty className="border px-4 sm:px-12">
          <EmptyHeader>
            <EmptyTitle>У вас пока нет заметок</EmptyTitle>
            <EmptyDescription>
              Создайте заметку, чтобы сохранить первую идею
            </EmptyDescription>
          </EmptyHeader>
          <AddNoteButton onAdd={onAdd} />
        </Empty>
      ) : (
        cards(notes, "Общих заметок пока нет")
      )}
      {selected && result?.state !== "failed" && (
        <NoteDetailsDialog
          key={selected}
          id={selected}
          session={session}
          onClose={closeDetails}
          onSchedule={(note) => onEdit(note, true, cardTrigger.current)}
        />
      )}
    </>
  )
}

function PrivateNotes({
  session,
  paused,
  version,
  retrying,
  onRetry,
  onLoaded,
  confirmSave,
}: {
  session: ReadSession
  paused: boolean
  version: number
  retrying: boolean
  onRetry: () => void
  onLoaded: (success: boolean) => void
  confirmSave: () => Promise<boolean>
}) {
  const [section, setSection] = useState<Section>("home")
  const [draft, setDraft] = useState<{
    note: PrivateNote | null
    schedule: boolean
  } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [saved, setSaved] = useState<{
    id: string
    fromHome: boolean
    message: string
  }>()
  const [focusNoteId, setFocusNoteId] = useState<string | null>(null)
  const [pairRevision, setPairRevision] = useState(0)
  const addTrigger = useRef<HTMLElement | null>(null)
  const clearFocusNote = useCallback(() => setFocusNoteId(null), [])
  const pairResult = useNoteRead<PairStatus>(
    "/api/pair",
    session,
    version + pairRevision,
    true
  )
  const pairStatus =
    pairResult?.state === "ready" ? pairResult.value : undefined

  function openDraft(trigger: HTMLElement) {
    addTrigger.current = trigger
    setSaved(undefined)
    setDraft({ note: null, schedule: section === "events" })
  }

  function openEdit(
    note: PrivateNote,
    schedule: boolean,
    trigger: HTMLElement | null
  ) {
    addTrigger.current = trigger
    setSaved(undefined)
    setSelected(null)
    setDraft({ note, schedule })
  }

  function changeSection(next: Section) {
    setSection(next)
    setSelected(null)
    setFocusNoteId(null)
  }

  return (
    <>
      {!paused && (
        <div className="phase-two-controls min-h-dvh lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
          <nav
            aria-label="Основная навигация"
            className="notes-navigation fixed inset-x-0 bottom-0 z-30 flex justify-around gap-2 border-t bg-card p-2 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:justify-start lg:border-t-0 lg:border-r lg:p-4"
          >
            {sections.map(({ id, Icon, label }) => {
              const active =
                section === id || (id === "mine" && section === "shared")
              return (
                <Button
                  key={id}
                  variant={active ? "secondary" : "ghost"}
                  aria-current={active ? "page" : undefined}
                  className="h-auto min-w-0 flex-1 flex-col gap-1 py-2 lg:flex-none lg:flex-row lg:justify-start lg:gap-2"
                  onClick={() => changeSection(id)}
                >
                  <Icon aria-hidden="true" />
                  {label}
                </Button>
              )
            })}
          </nav>
          <div className="min-w-0">
            <header className="flex items-center justify-end border-b px-4 py-3 sm:px-8">
              <AccountMenu />
            </header>
            <main className="mx-auto grid max-w-6xl gap-6 px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-8 lg:pb-8">
              {saved && (
                <div className="notes-notification fixed inset-x-4 z-40 mx-auto flex max-w-sm flex-wrap items-center gap-x-2 rounded-2xl border bg-card px-3 py-2 shadow-card lg:right-4 lg:bottom-4 lg:left-auto">
                  <span
                    role="status"
                    className="min-w-0 flex-1 basis-36 wrap-anywhere"
                  >
                    {saved.message}
                  </span>
                  {saved.fromHome && (
                    <Button
                      variant="link"
                      onClick={() => {
                        changeSection("mine")
                        setFocusNoteId(saved.id)
                        setSaved(undefined)
                      }}
                    >
                      Открыть в Моём
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    aria-label="Закрыть уведомление"
                    onClick={() => setSaved(undefined)}
                  >
                    <X />
                  </Button>
                </div>
              )}
              <NotesView
                key={`${section}-${version}`}
                section={section}
                session={session}
                onAdd={openDraft}
                onEdit={openEdit}
                selected={selected}
                onSelect={setSelected}
                focusNoteId={focusNoteId}
                onNoteFocused={clearFocusNote}
                pairStatus={pairStatus}
                onPairChange={() => setPairRevision((value) => value + 1)}
                onSectionChange={changeSection}
                retrying={retrying}
                onRetry={onRetry}
                onLoaded={onLoaded}
              />
            </main>
          </div>
        </div>
      )}
      {draft && (
        <AddNoteDialog
          note={draft.note}
          createShared={section === "shared"}
          scheduleEnabled={draft.schedule}
          canShare={Boolean(pairStatus?.pair?.hasPartner)}
          session={session}
          paused={paused}
          confirmSave={confirmSave}
          returnFocus={() =>
            addTrigger.current?.isConnected ? addTrigger.current : null
          }
          onClose={() => setDraft(null)}
          onSaved={(note) => {
            setSaved({
              id: note.id,
              fromHome: section === "home" && note.visibility !== "shared",
              message: draft.note
                ? "Заметка обновлена"
                : note.visibility === "shared"
                  ? "Заметка сохранена в Общем"
                  : "Заметка сохранена в Моём",
            })
            if (section === "mine" || section === "shared")
              setFocusNoteId(note.id)
            setDraft(null)
          }}
        />
      )}
    </>
  )
}

type AppStatus = "checking" | "signed-out" | "signed-in" | "unavailable"
const expiredMessage = "Войдите снова, чтобы открыть свои заметки"

export function NotesApplication({
  initialSessionView,
  initialStep,
  initialMessage,
}: {
  initialSessionView: string | null | undefined
  initialStep: AccountStep
  initialMessage?: string
}) {
  const [view, setView] = useState(initialSessionView ?? null)
  const [status, setStatus] = useState<AppStatus>(
    initialSessionView
      ? "signed-in"
      : initialSessionView === null
        ? "signed-out"
        : "unavailable"
  )
  const [version, setVersion] = useState(0)
  const [guest, setGuest] = useState(initialSessionView === null)
  const [expired, setExpired] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [announcement, setAnnouncement] = useState("")
  const activeView = useRef(initialSessionView ?? null)
  const hadSession = useRef(Boolean(initialSessionView))
  const manualRetry = useRef(false)
  const generation = useRef(0)
  const check = useRef<AbortController | null>(null)

  const getGeneration = useCallback(() => generation.current, [])
  const finishRetry = useCallback((success: boolean) => {
    if (!manualRetry.current) return
    manualRetry.current = false
    setRetrying(false)
    setAnnouncement(
      success
        ? "Данные обновлены"
        : "Не удалось обновить данные. Попробуйте ещё раз"
    )
  }, [])

  const checkSession = useCallback(
    async (discard = false) => {
      check.current?.abort()
      const controller = new AbortController()
      check.current = controller
      const started = ++generation.current
      if (discard) {
        activeView.current = null
        setView(null)
      }
      setStatus("checking")
      try {
        const response = await fetch("/api/auth/get-session", {
          cache: "no-store",
          signal: controller.signal,
        })
        if (!response.ok) throw new Error("SESSION_UNAVAILABLE")
        const data: { signedIn?: unknown; sessionView?: unknown } =
          await response.json()
        if (started !== generation.current || controller.signal.aborted)
          return undefined
        if (data.signedIn === false) {
          activeView.current = null
          setView(null)
          setExpired(hadSession.current)
          setGuest(true)
          setStatus("signed-out")
          finishRetry(true)
          return null
        }
        if (
          data.signedIn !== true ||
          typeof data.sessionView !== "string" ||
          !/^[A-Za-z0-9_-]{43}$/.test(data.sessionView)
        ) {
          throw new Error("SESSION_UNAVAILABLE")
        }
        activeView.current = data.sessionView
        hadSession.current = true
        setGuest(false)
        setView(data.sessionView)
        setVersion((value) => value + 1)
        setStatus("signed-in")
        return data.sessionView
      } catch {
        if (started === generation.current && !controller.signal.aborted) {
          setStatus("unavailable")
          finishRetry(false)
        }
        return undefined
      }
    },
    [finishRetry]
  )

  const onMismatch = useCallback(() => {
    void checkSession(true)
  }, [checkSession])

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "hidden") void checkSession()
    }
    const pause = () => {
      if (!activeView.current) return
      generation.current++
      check.current?.abort()
      flushSync(() => setStatus("checking"))
    }
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(sessionChannel)
    const onMessage = () => {
      void checkSession()
    }
    channel?.addEventListener("message", onMessage)
    window.addEventListener("focus", refresh)
    window.addEventListener("pageshow", refresh)
    window.addEventListener("pagehide", pause)
    return () => {
      channel?.close()
      window.removeEventListener("focus", refresh)
      window.removeEventListener("pageshow", refresh)
      window.removeEventListener("pagehide", pause)
      check.current?.abort()
    }
  }, [checkSession])

  function retry() {
    if (manualRetry.current) return
    manualRetry.current = true
    setRetrying(true)
    setAnnouncement("")
    void checkSession()
  }

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {view && (
        <PrivateNotes
          key={view}
          session={{ view, getGeneration, onMismatch }}
          paused={status !== "signed-in"}
          version={version}
          retrying={retrying}
          onRetry={retry}
          onLoaded={finishRetry}
          confirmSave={async () => {
            const confirmation = checkSession()
            const started = generation.current
            return (
              (await confirmation) === view && generation.current === started
            )
          }}
        />
      )}
      {status === "checking" && !retrying && <Loading />}
      {(status === "unavailable" || (status === "checking" && retrying)) && (
        <main className="mx-auto max-w-6xl p-4">
          <Unavailable retrying={retrying} onRetry={retry} />
        </main>
      )}
      {guest && (
        <div hidden={status !== "signed-out"}>
          <AccountPanel
            key={expired ? "expired" : "guest"}
            initialStep={expired ? "sign-in" : initialStep}
            initialMessage={expired ? expiredMessage : initialMessage}
          />
        </div>
      )}
    </>
  )
}
