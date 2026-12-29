"use client"

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react"
import { flushSync } from "react-dom"
import {
  CalendarDays,
  CirclePlus,
  Link,
  Loader2Icon,
  LockKeyhole,
  NotebookPen,
  Pencil,
  Users,
  X,
} from "lucide-react"
import { cn } from "cn"
import { useSearchParams } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { PairNotice } from "./pair-notice"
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
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { toastTimeout } from "@/components/ui/toast"
import {
  noteLimits,
  validateNoteText,
  type NoteField,
  type NoteFields,
  type NoteSchedule,
  type NoteView,
  type PrivateNote,
} from "@/lib/private-note"
import { AccountPanel, sessionChannel } from "./account-panel"
import { DashboardHeader } from "./dashboard-header"
import Loading from "./loading"
import {
  emptySchedule,
  NoteCalendar,
  UpcomingEvents,
  NoteCardSchedule,
  NoteScheduleFields,
  type ScheduleDraft,
} from "./note-events"
import { PairControls, type PairStatus } from "./pair-controls"
import {
  getSessionIssue,
  ReloadSession,
  showSessionError,
} from "./session-error"

type Section = NoteView
const titles: Record<Section, string> = {
  home: "Главная",
  mine: "Моё",
  secret: "Секретные",
  shared: "Общее",
  events: "События",
}

function NoteBadge({
  visibility,
  isSecret,
}: Pick<PrivateNote, "visibility" | "isSecret">) {
  const Icon = isSecret
    ? LockKeyhole
    : visibility === "shared"
      ? Users
      : NotebookPen
  const label = isSecret
    ? "Секретная"
    : visibility === "shared"
      ? "Общая"
      : "Личная"
  const colors = isSecret
    ? "bg-text-primary text-surface-app"
    : visibility === "shared"
      ? "bg-action-primary text-text-on-primary"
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
  const Icon = note.schedule ? CalendarDays : NotebookPen

  return (
    <Card
      interactive
      className="relative min-h-52 min-w-0 border border-border-default bg-surface-card"
    >
      <CardHeader className="flex flex-1 flex-col gap-3">
        <div className="grid size-10 place-items-center rounded-full bg-secondary text-primary">
          <Icon aria-hidden="true" className="size-5" />
        </div>
        <CardTitle className="line-clamp-2 text-xl/6 font-semibold tracking-tight wrap-anywhere">
          {note.title}
        </CardTitle>
        {note.description && (
          <CardDescription className="line-clamp-3 text-base wrap-anywhere">
            {note.description}
          </CardDescription>
        )}
        <div className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 self-stretch">
          {note.schedule && <NoteCardSchedule schedule={note.schedule} />}
          <div className="col-start-2 flex justify-end">
            <NoteBadge visibility={note.visibility} isSecret={note.isSecret} />
          </div>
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
          className="absolute top-(--space-3) right-(--space-3) size-11 rounded-full border-transparent bg-surface-card text-muted-foreground"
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
  result,
  onRetry,
  onClose,
  onSchedule,
}: {
  result: ReadResult<{ note: PrivateNote }> | undefined
  onRetry: () => void
  onClose: () => void
  onSchedule: (note: PrivateNote) => void
}) {
  const [attempt, setAttempt] = useState(0)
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
        {note?.description && (
          <p className="text-base wrap-anywhere whitespace-pre-wrap">
            {note.description}
          </p>
        )}
        {note?.schedule && (
          <p className="flex items-start gap-2 text-sm wrap-anywhere text-muted-foreground">
            <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
            <NoteCardSchedule schedule={note.schedule} />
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
            <Button
              onClick={() => {
                setAttempt((value) => value + 1)
                onRetry()
              }}
            >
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
  description: "Описание (необязательно)",
  link: "Ссылка (необязательно)",
}

function fieldMessage(field: NoteField, errors: NoteFields) {
  const code = errors[field]
  if (code === "REQUIRED") return "Добавьте название заметки"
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
  pairClosed,
  originalPairId,
  onPairCheck,
  canShare,
  defaultSecret,
  scheduleEnabled,
  session,
  paused,
  confirmSave,
  returnFocus,
  onClose,
  onSaved,
  onDeleted,
}: {
  note: PrivateNote | null
  createShared: boolean
  pairClosed: boolean
  originalPairId?: string
  onPairCheck: () => void
  canShare: boolean
  defaultSecret: boolean
  scheduleEnabled: boolean
  session: ReadSession
  paused: boolean
  confirmSave: () => Promise<boolean>
  returnFocus: () => HTMLElement | null
  onClose: () => void
  onSaved: (note: PrivateNote) => void
  onDeleted: () => void
}) {
  const initialValues = {
    title: note?.title ?? "",
    description: note?.description ?? "",
    link: note?.link ?? "",
  }
  const initialSchedule: ScheduleDraft = note?.schedule
    ? {
        ...emptySchedule,
        ...note.schedule,
        manualEnd: note.schedule.kind === "timed",
      }
    : { ...emptySchedule, kind: scheduleEnabled ? "all-day" : "none" }
  const isShared = note ? note.visibility === "shared" : createShared
  const [values, setValues] = useState(initialValues)
  // Режим доступа выбирается кнопками и фиксируется при создании.
  const [sharedSel, setSharedSel] = useState(isShared)
  const initialSecret = note?.isSecret ?? (!isShared && defaultSecret)
  const [isSecret, setSecret] = useState(initialSecret)
  const [aiAllowed, setAiAllowed] = useState(note?.aiAllowed ?? true)
  const aiChanged = aiAllowed !== (note?.aiAllowed ?? true)
  const [schedule, setSchedule] = useState<ScheduleDraft>(initialSchedule)
  const scheduleChanged =
    JSON.stringify(schedule) !== JSON.stringify(initialSchedule)
  const [errors, setErrors] = useState<NoteFields>({})
  const [failure, setFailure] = useState<{
    code: string
    connectionLost?: boolean
  }>()
  const [busy, setBusy] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteFailure, setDeleteFailure] = useState<string>()
  const pending = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const errorToast = useRef<HTMLDivElement>(null)
  const focusField = useRef<NoteField | undefined>(undefined)
  const operation = useRef<{ signature: string; key: string }>(null)
  const recovering = pairClosed && note?.visibility === "shared"
  const visibility = sharedSel && !recovering ? "shared" : "private"
  const showSchedule = scheduleEnabled || Boolean(note?.schedule)
  const failureMessage =
    failure?.code === "COPY_CHANGED"
      ? "Копия или исходная запись уже изменена. Ваш текст остался в форме, его можно скопировать."
      : failure?.code === "NOTE_NOT_FOUND"
        ? "Запись недоступна. Ваш текст остался в форме, его можно скопировать."
        : failure?.code === "INVALID_SCHEDULE"
          ? "Проверьте даты, время начала и окончания и часовой пояс."
          : failure?.code === "PAIR_REQUIRED"
            ? "Общее пространство сейчас недоступно."
            : failure?.code === "NOTE_RATE_LIMITED"
              ? "Слишком много заметок за минуту. Попробуйте через минуту."
              : failure?.code === "NOTE_LIMIT_REACHED"
                ? "Достигнут предел в 500 созданных заметок."
                : failure?.code === "AUTH_UNAVAILABLE"
                  ? "Перезагрузите страницу, чтобы продолжить."
                  : failure?.code === "SAVE_SESSION_UNCONFIRMED"
                    ? "Перезагрузите страницу и проверьте, сохранилась ли заметка."
                    : "Попробуйте сохранить ещё раз."
  const failureTitle =
    failure?.code === "AUTH_UNAVAILABLE" ||
    failure?.code === "SAVE_SESSION_UNCONFIRMED"
      ? "Не удалось проверить сессию."
      : "Не удалось сохранить заметку."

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

  const dismissFailure = useCallback(() => {
    if (errorToast.current?.contains(document.activeElement)) {
      form.current
        ?.querySelector<HTMLButtonElement>('button[type="submit"]')
        ?.focus()
    }
    setFailure(undefined)
  }, [])

  useEffect(() => {
    if (!failure) return
    const timer = window.setTimeout(dismissFailure, toastTimeout)
    return () => window.clearTimeout(timer)
  }, [failure, dismissFailure])

  function showErrors(next: NoteFields) {
    focusField.current = (["title", "description", "link"] as const).find(
      (field) => next[field]
    )
    setErrors(next)
  }

  function contentChanged() {
    return (
      JSON.stringify(values) !== JSON.stringify(initialValues) ||
      scheduleChanged ||
      isSecret !== initialSecret
    )
  }

  function requestClose() {
    if (pending.current) return
    if (aiChanged || contentChanged()) setConfirmDiscard(true)
    else onClose()
  }

  async function save() {
    if (pending.current || confirmDelete) return
    if (!note && sharedSel && pairClosed) {
      setFailure({ code: "PAIR_REQUIRED" })
      return
    }
    const { fields, text } = validateNoteText(values)
    showErrors(fields)
    setFailure(undefined)
    if (Object.keys(fields).length) return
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
    // Не перезаписываем выбор партнёра из ранее открытого редактора.
    const noteInput =
      note && aiChanged && !contentChanged()
        ? { aiAllowed }
        : {
            ...text,
            link: text.link ?? "",
            visibility,
            isSecret:
              !note || isSecret !== initialSecret ? isSecret : undefined,
            aiAllowed: !note || aiChanged ? aiAllowed : undefined,
            schedule: !note || scheduleChanged ? savedSchedule : undefined,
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
            ...(recovering
              ? { "X-Copy-Source-Revision": String(note.revision) }
              : {}),
            ...(!note && sharedSel && originalPairId
              ? { "X-Pair-Id": originalPairId }
              : {}),
          },
          body: JSON.stringify({
            ...noteInput,
            operationKey: note ? undefined : operation.current?.key,
          }),
          cache: "no-store",
        }
      )
      if (session.getGeneration() !== generation) {
        setFailure({ code: "SAVE_SESSION_UNCONFIRMED" })
        return
      }
      const sessionIssue = getSessionIssue(response, session.view)
      if (sessionIssue === "invalid") {
        session.onMismatch()
        return
      }
      if (sessionIssue === "unavailable") {
        setFailure({ code: "AUTH_UNAVAILABLE" })
        return
      }
      const payload: {
        note?: PrivateNote
        fields?: NoteFields
        code?: string
      } = await response.json()
      if (session.getGeneration() !== generation) {
        setFailure({ code: "SAVE_SESSION_UNCONFIRMED" })
        return
      }
      const receivedView = response.headers.get("X-Session-View")
      if (
        (response.status === 200 || response.status === 201) &&
        payload.note &&
        receivedView === session.view
      ) {
        if (await confirmSave()) onSaved(payload.note)
        else setFailure({ code: "SAVE_SESSION_UNCONFIRMED" })
      } else if (
        (response.status === 404 || response.status === 409) &&
        sharedSel &&
        !recovering
      ) {
        onPairCheck()
        setFailure({ code: payload.code ?? "PAIR_REQUIRED" })
      } else if (payload.fields) {
        showErrors(payload.fields)
      } else {
        setFailure({ code: payload.code ?? "NOTE_CREATE_FAILED" })
      }
    } catch {
      if (session.getGeneration() === generation) {
        setFailure({ code: "NOTE_CREATE_FAILED", connectionLost: true })
      }
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  async function remove() {
    if (!note || pending.current) return
    pending.current = true
    setBusy(true)
    setDeleteFailure(undefined)
    setFailure(undefined)
    const generation = session.getGeneration()
    const unconfirmed =
      "Не удалось подтвердить удаление. Перезагрузите страницу и проверьте список заметок."
    try {
      const response = await fetch(
        `/api/notes/${encodeURIComponent(note.id)}`,
        {
          method: "DELETE",
          headers: { "X-Session-View": session.view },
          cache: "no-store",
        }
      )
      if (session.getGeneration() !== generation) {
        setDeleteFailure(unconfirmed)
        return
      }
      const sessionIssue = getSessionIssue(response, session.view)
      if (sessionIssue === "invalid") {
        session.onMismatch()
        return
      }
      if (sessionIssue === "unavailable") {
        setDeleteFailure("Не удалось проверить сессию. Перезагрузите страницу.")
        return
      }
      if (
        (response.status === 204 || response.status === 404) &&
        response.headers.get("X-Session-View") === session.view
      ) {
        if (await confirmSave()) onDeleted()
        else setDeleteFailure(unconfirmed)
      } else {
        setDeleteFailure("Не удалось удалить заметку. Попробуйте ещё раз.")
      }
    } catch {
      setDeleteFailure("Проверьте подключение к интернету. " + unconfirmed)
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  if (paused) return null

  return (
    <Dialog
      open
      disablePointerDismissal={confirmDiscard || confirmDelete}
      onOpenChange={(open) => {
        if (!open && !confirmDiscard && !confirmDelete) requestClose()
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
          className="flex min-h-0 min-w-0 flex-1 flex-col gap-4"
        >
          <div className="-m-1 grid min-h-0 min-w-0 grid-cols-1 gap-4 overflow-y-auto p-1">
            {recovering && (
              <p role="status">
                Общее пространство закрыто. Изменения можно сохранить в вашу
                личную копию.
              </p>
            )}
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
                    required={field === "title"}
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
            <Field className="gap-2">
              {!note && (canShare || (sharedSel && pairClosed)) && (
                <>
                  <FieldLabel>Доступ</FieldLabel>
                  <div
                    role="group"
                    aria-label="Доступ к заметке"
                    className="flex gap-2"
                  >
                    <Button
                      type="button"
                      variant={!sharedSel ? "secondary" : "ghost"}
                      disabled={busy}
                      aria-pressed={!sharedSel}
                      onClick={() => setSharedSel(false)}
                    >
                      Личная
                    </Button>
                    <Button
                      type="button"
                      variant={sharedSel ? "secondary" : "ghost"}
                      disabled={busy}
                      aria-pressed={sharedSel}
                      aria-disabled={pairClosed}
                      onClick={() => {
                        if (pairClosed) return
                        setSharedSel(true)
                        setSecret(false)
                      }}
                    >
                      Общая
                    </Button>
                  </div>
                </>
              )}
              {!sharedSel && (
                <>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={isSecret}
                      disabled={busy}
                      onChange={(event) => setSecret(event.target.checked)}
                    />
                    Секретная заметка
                  </label>
                  <p className="text-sm text-muted-foreground">
                    Секретная заметка видна только вам в разделе «Секретные» и
                    скрыта с «Главной».
                  </p>
                </>
              )}
            </Field>
            <Field className="gap-1">
              <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
                Разрешить ассистенту
                <Switch
                  className="after:right-0"
                  aria-label="Разрешить ассистенту"
                  aria-describedby="note-ai-hint"
                  checked={!isSecret && aiAllowed}
                  disabled={busy || isSecret}
                  onCheckedChange={setAiAllowed}
                />
              </label>
              <p id="note-ai-hint" className="text-sm text-muted-foreground">
                {isSecret
                  ? "Секретные записи недоступны ассистенту."
                  : visibility === "shared"
                    ? "Действует для обоих участников. Категорию каждый включает в своих настройках."
                    : "Ассистент сможет использовать запись, если вы включите её категорию в настройках."}
              </p>
              {note?.aiAllowed &&
                !note.isSecret &&
                (isSecret || !aiAllowed) && (
                  <p role="status" className="text-sm text-destructive">
                    {visibility === "shared"
                      ? "После сохранения история диалога с ассистентом удалится у обоих участников."
                      : "После сохранения ваша история диалога с ассистентом удалится."}
                  </p>
                )}
            </Field>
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
            {note && !recovering && (
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={() => {
                  setFailure(undefined)
                  setDeleteFailure(undefined)
                  setConfirmDelete(true)
                }}
              >
                Удалить заметку
              </Button>
            )}
            <Button type="submit" disabled={busy} focusableWhenDisabled>
              {busy && !confirmDelete
                ? "Сохраняем заметку…"
                : recovering
                  ? "Сохранить в личную копию"
                  : "Сохранить заметку"}
            </Button>
          </DialogFooter>
        </form>
        {failure && (
          <div
            ref={errorToast}
            data-slot="note-save-toast"
            className="absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-10 ml-auto flex max-w-sm items-start gap-2 rounded-2xl border bg-popover p-3 text-popover-foreground shadow-lg sm:top-6 sm:right-6"
          >
            <p role="alert" className="flex-1 text-sm/5 wrap-anywhere">
              <strong className="text-destructive">{failureTitle}</strong>
              {failure.connectionLost && " Проверьте подключение."}{" "}
              {failureMessage} Код: {failure.code}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0"
              aria-label="Закрыть уведомление"
              onClick={dismissFailure}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        )}
      </DialogContent>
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
      <Dialog
        open={confirmDelete}
        onOpenChange={(open) => {
          if (!pending.current) setConfirmDelete(open)
        }}
      >
        <NoteWarningContent>
          <DialogHeader>
            <DialogTitle className="text-xl/6 font-semibold">
              Удалить заметку?
            </DialogTitle>
            <DialogDescription>
              Заметка «{note?.title}» будет удалена. Это действие нельзя
              отменить.
            </DialogDescription>
          </DialogHeader>
          {deleteFailure && (
            <p role="alert" className="text-sm text-destructive">
              {deleteFailure}
            </p>
          )}
          <NoteWarningActions>
            <DialogClose render={<Button variant="outline" disabled={busy} />}>
              Отмена
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void remove()}
            >
              {busy ? "Удаляем заметку…" : "Удалить заметку"}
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
    <Button aria-label={label} onClick={(event) => onAdd(event.currentTarget)}>
      <CirclePlus aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
      <span className="sm:hidden">Добавить</span>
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
  path: string | null,
  { view, getGeneration, onMismatch }: ReadSession,
  attempt: number
) {
  const [response, setResponse] = useState<{
    path: string
    attempt: number
    result: ReadResult<T>
    loaded: boolean
  }>()
  useEffect(() => {
    if (path === null) return
    const controller = new AbortController()
    const generation = getGeneration()
    const isCurrent = () =>
      !controller.signal.aborted && getGeneration() === generation
    async function load(url: string) {
      const setResult = (result: ReadResult<T>) =>
        setResponse((previous) => ({
          path: url,
          attempt,
          result,
          loaded:
            result.state === "ready" ||
            (previous?.path === url && previous.loaded),
        }))
      try {
        const response = await fetch(url, {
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
        if (url.startsWith("/api/notes?")) {
          const list = value as { notes: PrivateNote[]; before?: string }
          let before = list.before
          while (before && isCurrent()) {
            const next = await fetch(
              url + "&before=" + encodeURIComponent(before),
              { cache: "no-store", signal: controller.signal }
            )
            if (!isCurrent()) return
            if (
              next.status === 401 ||
              next.headers.get("X-Session-View") !== view
            ) {
              onMismatch()
              return
            }
            if (!next.ok) throw new Error("NOTES_UNAVAILABLE")
            const page: { notes: PrivateNote[]; before?: string } =
              await next.json()
            if (page.before === before) throw new Error("INVALID_CURSOR")
            list.notes.push(...page.notes)
            before = page.before
          }
        }
        if (isCurrent()) setResult({ state: "ready", value })
      } catch {
        if (isCurrent()) setResult({ state: "failed" })
      }
    }
    void load(path)
    return () => controller.abort()
  }, [path, view, getGeneration, onMismatch, attempt])
  const current = response?.path === path ? response : undefined
  return {
    result: current?.result,
    loaded: current?.loaded ?? false,
    pending: path !== null && current?.attempt !== attempt,
  }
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
  result,
  detailResult,
  onRetryDetails,
  session,
  onAdd,
  onEdit,
  selected,
  onSelect,
  focusNoteId,
  onNoteFocused,
  pairStatus,
  pairPending,
  onPairChange,
  onSectionChange,
  retrying,
  onRetry,
}: {
  section: Section
  result: ReadResult<{ notes: PrivateNote[] }> | undefined
  detailResult: ReadResult<{ note: PrivateNote }> | undefined
  onRetryDetails: () => void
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
  pairPending: boolean
  onPairChange: () => void
  onSectionChange: (section: Section) => void
  retrying: boolean
  onRetry: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const cardTrigger = useRef<HTMLElement | null>(null)
  const focusCard = useRef<HTMLButtonElement>(null)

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
        <p className="notes-empty rounded-(--radius-card) border border-dashed bg-card px-5 py-10 text-center text-muted-foreground">
          {empty}
        </p>
      )
    }
    return (
      <div
        className={cn(
          "grid min-w-0 gap-4 sm:grid-cols-2",
          section !== "home" && section !== "events" && "xl:grid-cols-3"
        )}
      >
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

  const notes = result?.state === "ready" ? result.value.notes : undefined
  const canAddInHeader =
    section === "home" ||
    section === "events" ||
    (section === "shared" ? !!pairStatus?.pair : !!notes)

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1
          ref={heading}
          tabIndex={-1}
          className="font-serif text-3xl tracking-tight sm:text-5xl"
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
      {(section === "mine" || section === "secret" || section === "shared") && (
        <div
          role="group"
          aria-label="Пространства заметок"
          className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg border bg-card p-1"
        >
          {(["mine", "secret", "shared"] as const).map((workspace) => (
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
      {section === "shared" && !pairStatus && !pairPending && (
        <Unavailable retrying={retrying} onRetry={onPairChange} />
      )}
      {section === "shared" && pairStatus && (
        <PairControls
          status={pairStatus}
          checking={retrying || pairPending}
          onCheck={onRetry}
          sessionView={session.view}
          getGeneration={session.getGeneration}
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
        <div className="grid min-w-0 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="grid min-w-0 gap-8">
            <section aria-labelledby="home-personal" className="grid gap-3">
              <h2
                id="home-personal"
                className="flex items-center gap-2 text-xl font-semibold"
              >
                <NotebookPen
                  className="size-5 text-primary"
                  aria-hidden="true"
                />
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
              <Button
                variant="link"
                className="justify-self-start"
                onClick={() => onSectionChange("shared")}
              >
                Открыть общее пространство
              </Button>
            </section>
          </div>
          <UpcomingEvents
            notes={notes}
            onOpen={(id, trigger) => {
              cardTrigger.current = trigger
              onSelect(id)
            }}
            onCalendar={() => onSectionChange("events")}
          />
        </div>
      ) : section === "events" ? (
        <NoteCalendar
          notes={notes}
          renderNotes={(events) => cards(events, "На этот день событий нет")}
        />
      ) : section === "secret" && !notes.length ? (
        <Empty className="notes-empty border bg-card px-4 sm:px-12">
          <EmptyHeader>
            <EmptyTitle>Секретных заметок пока нет</EmptyTitle>
            <EmptyDescription>
              Секретная заметка видна только вам и скрыта с «Главной»
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : section === "mine" && !notes.length ? (
        <Empty className="notes-empty border bg-card px-4 sm:px-12">
          <EmptyHeader>
            <EmptyTitle>У вас пока нет заметок</EmptyTitle>
            <EmptyDescription>
              Создайте заметку, чтобы сохранить первую идею
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        cards(
          notes,
          section === "secret"
            ? "Секретных заметок пока нет"
            : "Общих заметок пока нет"
        )
      )}
      {selected && result?.state !== "failed" && (
        <NoteDetailsDialog
          key={selected}
          result={detailResult}
          onRetry={onRetryDetails}
          onClose={closeDetails}
          onSchedule={(note) => onEdit(note, true, cardTrigger.current)}
        />
      )}
    </>
  )
}

function RefreshOverlay() {
  const overlay = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = overlay.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={overlay}
      data-slot="notes-refresh"
      aria-label="Обновляем данные…"
      className="fixed inset-0 m-auto bg-transparent p-0 text-white backdrop:bg-black/45"
      onCancel={(event) => event.preventDefault()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div role="progressbar" aria-label="Обновление данных">
        <Loader2Icon
          aria-hidden="true"
          className="size-10 motion-safe:animate-spin"
        />
      </div>
    </dialog>
  )
}

function PrivateNotes({
  session,
  paused,
  checking,
  refreshing,
  version,
  retrying,
  onRetry,
  onLoaded,
  confirmSave,
}: {
  session: ReadSession
  paused: boolean
  checking: boolean
  refreshing: boolean
  version: number
  retrying: boolean
  onRetry: () => void
  onLoaded: (version: number, success: boolean) => void
  confirmSave: () => Promise<boolean>
}) {
  const requestedSection = useSearchParams().get("section")
  const section =
    requestedSection === "mine" ||
    requestedSection === "secret" ||
    requestedSection === "shared" ||
    requestedSection === "events"
      ? requestedSection
      : "home"
  const [draft, setDraft] = useState<{
    note: PrivateNote | null
    schedule: boolean
    pairId?: string
  } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [detailRevision, setDetailRevision] = useState(0)
  const [saved, setSaved] = useState<{ message: string }>()
  const [focusNoteId, setFocusNoteId] = useState<string | null>(null)
  const [pairRevision, setPairRevision] = useState(0)

  useEffect(() => {
    if (!saved) return
    const timer = window.setTimeout(() => setSaved(undefined), toastTimeout)
    return () => window.clearTimeout(timer)
  }, [saved])

  const addTrigger = useRef<HTMLElement | null>(null)
  const clearFocusNote = useCallback(() => setFocusNoteId(null), [])
  const notes = useNoteRead<{ notes: PrivateNote[] }>(
    `/api/notes?view=${section}`,
    session,
    version + pairRevision
  )
  const pair = useNoteRead<PairStatus>(
    "/api/pair",
    session,
    version + pairRevision
  )
  const profile = useNoteRead<{ name: string }>(
    "/api/profile",
    session,
    version
  )
  const details = useNoteRead<{ note: PrivateNote }>(
    selected ? `/api/notes/${encodeURIComponent(selected)}` : null,
    session,
    version + detailRevision
  )
  const waitingForData = notes.pending || pair.pending || details.pending
  const blocking =
    !paused && notes.loaded && (checking || (refreshing && waitingForData))
  const pairStatus =
    pair.result?.state === "ready" ? pair.result.value : undefined
  const displayName =
    profile.result?.state === "ready" ? profile.result.value.name : undefined
  const listState = notes.result?.state

  useEffect(() => {
    if (!paused && !checking && !waitingForData) {
      onLoaded(version, listState === "ready")
    }
  }, [paused, checking, waitingForData, onLoaded, version, listState])

  useEffect(() => {
    function resetSelection() {
      setPairRevision((v) => v + 1)
      setSelected(null)
      setFocusNoteId(null)
    }
    window.addEventListener("popstate", resetSelection)
    return () => window.removeEventListener("popstate", resetSelection)
  }, [])

  function openDraft(trigger: HTMLElement) {
    setPairRevision((v) => v + 1)
    addTrigger.current = trigger
    setSaved(undefined)
    setDraft({
      note: null,
      schedule: section === "events",
      pairId: pairStatus?.pair?.id,
    })
  }

  function openEdit(
    note: PrivateNote,
    schedule: boolean,
    trigger: HTMLElement | null
  ) {
    if (note.visibility === "shared") setPairRevision((v) => v + 1)
    addTrigger.current = trigger
    setSaved(undefined)
    setSelected(null)
    setDraft({ note, schedule, pairId: note.pairId ?? undefined })
  }

  function changeSection(next: Section) {
    setPairRevision((v) => v + 1)
    if (next !== section) {
      const url = new URL(window.location.href)
      if (next === "home") url.searchParams.delete("section")
      else url.searchParams.set("section", next)
      if (next !== "events") url.searchParams.delete("date")
      window.history.pushState(null, "", url)
    }
    setSelected(null)
    setFocusNoteId(null)
  }

  return (
    <>
      <div hidden={paused}>
        <div className="phase-two-controls notes-shell min-h-dvh">
          <DashboardHeader
            section={section}
            displayName={displayName}
            onSectionChange={changeSection}
          />
          <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-8 sm:pt-10 lg:pb-12">
            {!draft && !paused && (
              <PairNotice sessionView={session.view} revision={pairRevision} />
            )}
            {saved && (
              <div className="notes-notification fixed inset-x-4 z-40 mx-auto flex max-w-sm items-center justify-between gap-2 rounded-2xl border bg-card p-2 shadow-card lg:right-4 lg:bottom-4 lg:left-auto">
                <span
                  role="status"
                  className="min-w-0 text-sm font-bold wrap-anywhere"
                >
                  {saved.message}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="relative size-4 rounded-full border-0 after:absolute after:-inset-2 after:content-['']"
                  aria-label="Закрыть уведомление"
                  onClick={() => setSaved(undefined)}
                >
                  <X className="size-3" aria-hidden="true" />
                </Button>
              </div>
            )}
            <NotesView
              key={section}
              section={section}
              result={notes.result}
              detailResult={
                !details.pending || details.result?.state === "ready"
                  ? details.result
                  : undefined
              }
              onRetryDetails={() => setDetailRevision((value) => value + 1)}
              session={session}
              onAdd={openDraft}
              onEdit={openEdit}
              selected={paused ? null : selected}
              onSelect={(id) => {
                setSelected(id)
                if (id) {
                  setDetailRevision((value) => value + 1)
                  setPairRevision((v) => v + 1)
                }
              }}
              focusNoteId={blocking ? null : focusNoteId}
              onNoteFocused={clearFocusNote}
              pairStatus={pairStatus}
              pairPending={pair.pending}
              onPairChange={() => setPairRevision((value) => value + 1)}
              onSectionChange={changeSection}
              retrying={retrying}
              onRetry={onRetry}
            />
          </main>
        </div>
      </div>
      {draft && (
        <AddNoteDialog
          note={draft.note}
          createShared={section === "shared"}
          pairClosed={
            !!draft.pairId &&
            !!pairStatus &&
            draft.pairId !== pairStatus.pair?.id
          }
          originalPairId={draft.pairId}
          onPairCheck={() => {
            setPairRevision((v) => v + 1)
            onRetry()
          }}
          canShare={!!pairStatus?.pair && draft.pairId === pairStatus.pair.id}
          defaultSecret={section === "secret"}
          scheduleEnabled={draft.schedule}
          session={session}
          paused={paused}
          confirmSave={confirmSave}
          returnFocus={() =>
            addTrigger.current?.isConnected
              ? addTrigger.current
              : document.querySelector<HTMLElement>("main h1")
          }
          onClose={() => setDraft(null)}
          onSaved={(note) => {
            const target =
              note.visibility === "shared"
                ? "shared"
                : note.isSecret
                  ? "secret"
                  : "mine"
            setSaved({
              message: draft.note
                ? "Заметка обновлена"
                : target === "shared"
                  ? "Заметка сохранена в Общем"
                  : target === "secret"
                    ? "Заметка сохранена в Секретных"
                    : "Заметка сохранена в Моём",
            })
            if (section === target) setFocusNoteId(note.id)
            setDraft(null)
          }}
          onDeleted={() => {
            addTrigger.current = null
            setSelected(null)
            setFocusNoteId(null)
            setSaved({ message: "Заметка удалена" })
            setDraft(null)
          }}
        />
      )}
      {blocking && <RefreshOverlay />}
    </>
  )
}

type AppStatus =
  "checking" | "signed-out" | "signed-in" | "unavailable" | "reload-required"
const expiredMessage = "Войдите снова, чтобы открыть свои заметки"

async function fetchSessionView(signal?: AbortSignal) {
  const response = await fetch("/api/auth/get-session", {
    cache: "no-store",
    signal,
  })
  if (!response.ok) throw new Error("SESSION_UNAVAILABLE")
  const data: { signedIn?: unknown; sessionView?: unknown } =
    await response.json()
  if (data.signedIn === false) return null
  if (
    data.signedIn !== true ||
    typeof data.sessionView !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(data.sessionView)
  ) {
    throw new Error("SESSION_UNAVAILABLE")
  }
  return data.sessionView
}

export function NotesApplication({
  initialSessionView,
  initialMessage,
}: {
  initialSessionView: string | null | undefined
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
  const [refreshing, setRefreshing] = useState(false)
  const [pagePaused, setPagePaused] = useState(false)
  const [guest, setGuest] = useState(initialSessionView === null)
  const [expired, setExpired] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [announcement, setAnnouncement] = useState("")
  const activeView = useRef(initialSessionView ?? null)
  const hadSession = useRef(Boolean(initialSessionView))
  const manualRetry = useRef(false)
  const reloadRequired = useRef(false)
  const generation = useRef(0)
  const check = useRef<{
    controller: AbortController
    promise: Promise<void>
  } | null>(null)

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

  const finishLoad = useCallback(
    (loadedVersion: number, success: boolean) => {
      if (generation.current !== loadedVersion) return
      setRefreshing(false)
      finishRetry(success)
    },
    [finishRetry]
  )

  const checkSession = useCallback(
    (mode: "refresh" | "restart" = "refresh") => {
      if (reloadRequired.current) return
      if (mode === "refresh" && check.current) return check.current.promise
      check.current?.controller.abort()
      const controller = new AbortController()
      const started = ++generation.current
      setStatus("checking")
      async function verify() {
        try {
          const checkedView = await fetchSessionView(controller.signal)
          if (started !== generation.current || controller.signal.aborted)
            return
          if (checkedView === null) {
            activeView.current = null
            setView(null)
            setExpired(hadSession.current)
            setGuest(true)
            setPagePaused(false)
            setRefreshing(false)
            setStatus("signed-out")
            finishRetry(true)
            return
          }
          setRefreshing(activeView.current === checkedView)
          activeView.current = checkedView
          hadSession.current = true
          setGuest(false)
          setView(checkedView)
          setVersion(started)
          setPagePaused(false)
          setStatus("signed-in")
        } catch {
          if (started === generation.current && !controller.signal.aborted) {
            setPagePaused(false)
            setRefreshing(false)
            setStatus("unavailable")
            finishRetry(false)
          }
        }
      }
      const promise = verify().finally(() => {
        if (check.current?.controller === controller) check.current = null
      })
      check.current = { controller, promise }
      return promise
    },
    [finishRetry]
  )

  const onMismatch = useCallback(() => {
    if (reloadRequired.current) return
    reloadRequired.current = true
    generation.current++
    check.current?.controller.abort()
    check.current = null
    activeView.current = null
    setView(null)
    setPagePaused(false)
    setRefreshing(false)
    setStatus("reload-required")
    finishRetry(false)
    showSessionError("invalid")
  }, [finishRetry])

  async function confirmSave(expectedView: string) {
    const started = generation.current
    try {
      const checkedView = await fetchSessionView()
      if (started !== generation.current) return false
      if (checkedView !== expectedView) {
        onMismatch()
        return false
      }
      setRefreshing(true)
      setVersion(++generation.current)
      return true
    } catch {
      return false
    }
  }

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void checkSession()
    }
    const pause = () => {
      if (!activeView.current) return
      generation.current++
      check.current?.controller.abort()
      check.current = null
      flushSync(() => {
        setPagePaused(true)
        setStatus("checking")
      })
    }
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(sessionChannel)
    const onMessage = () => {
      if (activeView.current) setPagePaused(true)
      void checkSession("restart")
    }
    const focus = () => {
      if (activeView.current) void checkSession()
    }
    window.addEventListener("focus", focus)
    channel?.addEventListener("message", onMessage)
    window.addEventListener("pageshow", restore)
    window.addEventListener("pagehide", pause)
    return () => {
      window.removeEventListener("focus", focus)
      channel?.close()
      window.removeEventListener("pageshow", restore)
      window.removeEventListener("pagehide", pause)
      check.current?.controller.abort()
      check.current = null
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
          paused={pagePaused || status === "unavailable"}
          checking={status === "checking"}
          refreshing={refreshing}
          version={version}
          retrying={retrying}
          onRetry={retry}
          onLoaded={finishLoad}
          confirmSave={() => confirmSave(view)}
        />
      )}
      {status === "checking" && (!view || pagePaused) && !retrying && (
        <Loading />
      )}
      {(status === "unavailable" ||
        (status === "checking" && !view && retrying)) && (
        <main className="mx-auto max-w-6xl p-4">
          <Unavailable retrying={retrying} onRetry={retry} />
        </main>
      )}
      {status === "reload-required" && (
        <main className="mx-auto max-w-6xl p-4">
          <ReloadSession />
        </main>
      )}
      {guest && (
        <div hidden={status !== "signed-out"}>
          <AccountPanel
            key={expired ? "expired" : "guest"}
            initialMessage={expired ? expiredMessage : initialMessage}
          />
        </div>
      )}
    </>
  )
}
