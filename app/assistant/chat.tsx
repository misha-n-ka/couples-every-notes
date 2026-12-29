"use client"

import {
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  CalendarClock,
  FileText,
  Heart,
  Loader2,
  MessageCircleHeart,
  Plus,
  RotateCcw,
  Sparkles,
} from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"

import { PairNotice } from "../pair-notice"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  clearLegacyAssistantDialog,
  questionLimit,
  reconcileDialog,
  type Dialog,
  type AssistantRequest,
  type AssistantResponse,
} from "@/lib/assistant"
import { DashboardHeader } from "../dashboard-header"
import { getSessionIssue, ReloadSession } from "../session-error"

const examples = [
  { text: "Куда сходить на творческое свидание?", Icon: Heart },
  { text: "Какие планы на этой неделе?", Icon: CalendarDays },
  { text: "Какие события пересекаются завтра?", Icon: CalendarClock },
]

function Question({ text }: { text: string }) {
  return (
    <p className="ml-auto w-fit max-w-[88%] rounded-3xl rounded-br-md bg-action-primary px-4 py-3 wrap-anywhere whitespace-pre-wrap text-text-on-primary sm:max-w-[80%]">
      <span className="sr-only">Вы</span>
      <span>{text}</span>
    </p>
  )
}

const unavailable = "Не удалось получить ответ. Попробуйте ещё раз."
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

function validResult(
  value: Partial<AssistantResponse> | null
): value is AssistantResponse {
  return (
    typeof value?.answer === "string" &&
    typeof value.partial === "boolean" &&
    typeof value.empty === "boolean" &&
    typeof value.timeZone === "string" &&
    typeof value.historyTruncated === "boolean" &&
    (value.continuation === undefined ||
      (typeof value.continuation?.signature === "string" &&
        Array.isArray(value.continuation.turns) &&
        value.continuation.turns.every(
          (turn) =>
            typeof turn?.question === "string" &&
            typeof turn.answer === "string"
        ))) &&
    Array.isArray(value.sources) &&
    value.sources.every(
      (source) =>
        typeof source?.id === "string" &&
        uuid.test(source.id) &&
        typeof source.title === "string"
    )
  )
}

export function AssistantScreen({
  sessionView,
  displayName,
}: {
  sessionView: string
  displayName?: string
}) {
  const [expired, setExpired] = useState(false)
  const expire = useCallback(() => setExpired(true), [])
  if (expired)
    return (
      <main className="mx-auto max-w-xl p-6">
        <ReloadSession />
      </main>
    )

  return (
    <div className="phase-two-controls notes-shell flex h-dvh flex-col">
      <DashboardHeader section="assistant" displayName={displayName} />
      <main className="mx-auto mb-[calc(4.25rem+max(0.5rem,env(safe-area-inset-bottom)))] flex min-h-0 w-full max-w-3xl flex-1 flex-col overflow-y-auto overscroll-contain lg:mb-0">
        <h1 className="sr-only">Ассистент</h1>
        <PairNotice sessionView={sessionView} />
        <AssistantChat sessionView={sessionView} onSessionInvalid={expire} />
      </main>
    </div>
  )
}

function AssistantChat({
  sessionView,
  onSessionInvalid,
}: {
  sessionView: string
  onSessionInvalid: () => void
}) {
  const [question, setQuestion] = useState("")
  const [dialog, setDialog] = useState<Dialog>([])
  const [restoring, setRestoring] = useState(true)
  const [before, setBefore] = useState<string | null>(null)
  const [historyBusy, setHistoryBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const version = useRef("")
  const context = useRef<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const request = useRef<AbortController | null>(null)

  const input = useRef<HTMLTextAreaElement>(null)
  const latest = useRef<HTMLElement>(null)

  const loadHistory = useCallback(
    async function loadPage(cursor?: string): Promise<void> {
      const controller = new AbortController()
      request.current = controller
      try {
        const response = await fetch(
          "/api/assistant/history" +
            (cursor ? "?before=" + encodeURIComponent(cursor) : ""),
          {
            headers: {
              "X-Session-View": sessionView,
              "X-Dialog-Version": version.current,
            },
            cache: "no-store",
            signal: controller.signal,
          }
        )
        if (controller.signal.aborted) return
        if (getSessionIssue(response, sessionView) === "invalid") {
          onSessionInvalid()
          return
        }
        if (cursor && response.status === 409) {
          setDialog([])
          setBefore(null)
          await loadPage()
          return
        }
        const current = response.headers.get("X-Assistant-Context")
        const received = response.headers.get("X-Dialog-Version")
        if (
          !response.ok ||
          !current ||
          !received ||
          response.headers.get("X-Session-View") !== sessionView
        )
          throw new Error("HISTORY_UNAVAILABLE")
        const page: { dialog: Dialog; before: string | null } =
          await response.json()
        if (controller.signal.aborted) return
        if (
          !Array.isArray(page.dialog) ||
          !page.dialog.every(
            (item) =>
              typeof item?.question === "string" && validResult(item.result)
          ) ||
          (page.before !== null && !/^[1-9]\d*$/.test(page.before))
        )
          throw new Error("INVALID_HISTORY")
        const previous = context.current
        context.current = current
        version.current = received
        setBefore(page.before)
        setDialog((existing) =>
          cursor
            ? [...page.dialog, ...reconcileDialog(existing, previous, current)]
            : page.dialog
        )
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        if (request.current === controller && !controller.signal.aborted) {
          request.current = null
          setRestoring(false)
          setHistoryBusy(false)
        }
      }
    },
    [sessionView, onSessionInvalid]
  )

  useEffect(() => {
    clearLegacyAssistantDialog()
    void loadHistory()
    const refresh = () => {
      if (!request.current) void loadHistory()
    }
    window.addEventListener("focus", refresh)
    return () => {
      window.removeEventListener("focus", refresh)
      request.current?.abort()
    }
  }, [loadHistory])
  const last = dialog.at(-1)
  useEffect(() => {
    latest.current?.scrollIntoView({ block: "nearest" })
  }, [last, pending])

  function edit(value: string) {
    setQuestion(value)
    setError("")
  }

  async function newDialog() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setPending(false)
    setHistoryBusy(true)
    setError("")
    try {
      const response = await fetch("/api/assistant/history", {
        method: "DELETE",
        cache: "no-store",
        signal: controller.signal,
        headers: {
          "X-Session-View": sessionView,
          "X-Dialog-Version": version.current,
        },
      })
      if (controller.signal.aborted) return
      if (getSessionIssue(response, sessionView) === "invalid") {
        onSessionInvalid()
        return
      }
      if (response.status === 409) {
        setDialog([])
        await loadHistory()
        setError("Диалог изменился. Проверьте историю перед удалением.")
        return
      }
      const next = response.headers.get("X-Dialog-Version")
      if (
        !response.ok ||
        !next ||
        response.headers.get("X-Session-View") !== sessionView
      )
        throw new Error("DELETE_FAILED")
      version.current = next
      context.current = null
      setDialog([])
      setBefore(null)
      edit("")
      input.current?.focus()
    } catch {
      if (!controller.signal.aborted)
        setError("Не удалось удалить диалог. Повторите попытку.")
    } finally {
      if (request.current === controller) {
        request.current = null
        setHistoryBusy(false)
      }
    }
  }

  async function ask() {
    const value = question.trim()
    if (!value || request.current) return
    const controller = new AbortController()
    request.current = controller
    setError("")
    setPending(true)
    try {
      const timeZone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Moscow"
      const continuation =
        last?.result.timeZone === timeZone
          ? last.result.continuation
          : undefined
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Dialog-Version": version.current,
          ...(context.current
            ? { "X-Assistant-Context": context.current }
            : {}),
          "X-Session-View": sessionView,
        },
        body: JSON.stringify({
          question: value,
          timeZone,
          ...(continuation ? { continuation } : {}),
        } satisfies AssistantRequest),
        cache: "no-store",
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (getSessionIssue(response, sessionView) === "invalid") {
        onSessionInvalid()
        return
      }
      const contextId = response.headers.get("X-Assistant-Context")
      if (!response.ok) {
        const retryAfter = response.headers.get("Retry-After")
        if (response.status === 409) {
          const body: { code?: string } = await response
            .json()
            .catch(() => ({}))
          if (controller.signal.aborted) return
          if (body.code === "DIALOG_CHANGED") {
            setDialog([])
            setPending(false)
            setHistoryBusy(true)
            await loadHistory()
            setError("Диалог изменился. Проверьте историю и повторите вопрос.")
            return
          }
          if (body.code === "CONTEXT_CHANGED") {
            const updated = reconcileDialog(dialog, context.current, contextId)
            if (updated.length && updated !== dialog) {
              context.current = contextId
              setDialog(updated)
              setError("Заметки изменились во время ответа. Повторите вопрос.")
              return
            }
            setDialog([])
            setBefore(null)
            context.current = null
            edit("")
            setError(
              "Доступные записи или контекст изменились. Начните новый диалог."
            )
          } else setError(unavailable)
        } else if (
          response.status === 429 &&
          retryAfter &&
          /^\d+$/.test(retryAfter)
        )
          setError(`Слишком много запросов. Повторите через ${retryAfter} сек.`)
        else setError(unavailable)
        return
      }

      const body: Partial<AssistantResponse> | null = await response.json()
      if (controller.signal.aborted) return
      if (
        response.headers.get("X-Session-View") !== sessionView ||
        !validResult(body)
      )
        throw new Error("INVALID_RESPONSE")
      const previous = reconcileDialog(dialog, context.current, contextId)
      const next = [...previous, { question: value, result: body }]
      context.current = contextId
      setDialog(next)
      version.current =
        response.headers.get("X-Dialog-Version") ?? version.current
      setQuestion("")
    } catch {
      if (!controller.signal.aborted) setError(unavailable)
    } finally {
      if (!controller.signal.aborted) {
        request.current = null
        setPending(false)
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    input.current?.focus({ preventScroll: true })
    void ask()
  }

  if (failed)
    return (
      <div className="p-4">
        <p role="alert">Не удалось загрузить историю диалога.</p>
        <ReloadSession />
      </div>
    )
  if (restoring)
    return (
      <p role="status" className="p-4">
        Загрузка диалога…
      </p>
    )

  const retry = !!error && !!question.trim()

  return (
    <>
      {(dialog.length > 0 || pending || error) && (
        <Button
          type="button"
          variant="ghost"
          className="mt-2 mr-4 min-h-11 shrink-0 self-end"
          disabled={historyBusy}
          onClick={newDialog}
        >
          <Plus aria-hidden="true" />
          Новый диалог
        </Button>
      )}
      <div className="flex flex-1 flex-col px-4 py-5 sm:px-6 sm:py-8 [@media(min-height:32rem)]:overflow-y-auto">
        {!dialog.length && !pending && (
          <div className="mx-auto my-auto w-full max-w-md">
            <div className="relative mx-auto grid size-16 place-items-center rounded-full bg-surface-secondary text-primary max-sm:size-12">
              <MessageCircleHeart className="size-8" aria-hidden="true" />
              <Sparkles
                className="absolute -top-1 -right-1 size-5 fill-primary"
                aria-hidden="true"
              />
            </div>
            <h2 className="mt-4 mb-6 text-center font-serif text-3xl tracking-tight max-sm:my-3 sm:text-4xl">
              Чем могу помочь?
            </h2>
            <div className="grid gap-3 max-sm:gap-2">
              {examples.map(({ text, Icon }) => (
                <Button
                  key={text}
                  type="button"
                  variant="outline"
                  className="h-auto justify-start gap-3 rounded-2xl bg-surface-card px-4 py-3 text-left max-sm:py-2 dark:bg-surface-card"
                  onClick={() => {
                    edit(text)
                    input.current?.focus()
                  }}
                >
                  <Icon aria-hidden="true" className="size-5 text-primary" />
                  {text}
                  <ArrowUpRight
                    aria-hidden="true"
                    className="ml-auto text-muted-foreground"
                  />
                </Button>
              ))}
            </div>
          </div>
        )}
        {before && (
          <Button
            type="button"
            className="mx-auto mb-4 shrink-0"
            variant="outline"
            disabled={pending || historyBusy}
            onClick={() => {
              setHistoryBusy(true)
              setError("")
              void loadHistory(before)
            }}
          >
            {historyBusy ? "Загрузка…" : "Показать предыдущие сообщения"}
          </Button>
        )}
        <div
          role="log"
          aria-label="Диалог с ассистентом"
          aria-live="polite"
          className="grid min-w-0 gap-6"
        >
          {dialog.map(({ question: asked, result, contextReset }, index) => (
            <div key={index} className="grid min-w-0 gap-4">
              <Question text={asked} />
              <section
                ref={
                  index === dialog.length - 1 && !pending ? latest : undefined
                }
                aria-label="Ответ ассистента"
                className="flex min-w-0 items-start gap-2 sm:gap-3"
              >
                <MessageCircleHeart
                  aria-hidden="true"
                  className="size-9 shrink-0 rounded-full bg-surface-secondary p-2 text-primary"
                />
                <div className="grid max-w-[88%] min-w-0 gap-2 rounded-3xl rounded-tl-md border bg-surface-card px-4 py-3 wrap-anywhere sm:max-w-[80%]">
                  {result.historyTruncated && (
                    <p role="status">
                      Контекст диалога сокращён. Ранние сообщения не
                      учитываются.
                    </p>
                  )}
                  {result.partial && (
                    <p role="status">
                      {result.answer || result.empty
                        ? "Учтена только часть доступных записей. Уточните выбор в настройках."
                        : "Доступных записей слишком много для ответа. Запрос к модели не отправлен. Уточните выбор в настройках."}
                    </p>
                  )}
                  {result.empty && (
                    <p>
                      {result.partial
                        ? "В проверенной части записей совпадений нет."
                        : "В доступных записях ничего не найдено"}
                    </p>
                  )}
                  {result.answer && (
                    <p className="wrap-anywhere whitespace-pre-wrap">
                      {result.answer}
                    </p>
                  )}

                  {result.sources.length > 0 && (
                    <div className="mt-1 grid min-w-0 gap-2 border-t pt-3">
                      <h3 className="text-sm font-semibold">Источники</h3>
                      <ul className="flex min-w-0 flex-wrap gap-2">
                        {result.sources.map((source) => (
                          <li key={source.id} className="min-w-0">
                            <Link
                              href={`/assistant/sources/${source.id}`}
                              prefetch={false}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex min-h-11 items-center gap-2 rounded-xl bg-surface-secondary px-3 py-2 text-sm font-medium text-text-on-secondary hover:underline"
                            >
                              <FileText
                                aria-hidden="true"
                                className="size-4 shrink-0"
                              />
                              {source.title}
                              <ArrowUpRight
                                aria-hidden="true"
                                className="size-4 shrink-0"
                              />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Часовой пояс — {result.timeZone}
                  </p>
                </div>
              </section>
              {contextReset && (
                <p
                  role="status"
                  className="border-t pt-4 text-center text-sm text-muted-foreground"
                >
                  Заметки изменились. Контекст ассистента обновлён.
                </p>
              )}
            </div>
          ))}
          {pending && (
            <section ref={latest} className="grid min-w-0 gap-4">
              <Question text={question.trim()} />
              <p
                role="status"
                className="flex items-center gap-2 text-sm text-muted-foreground"
              >
                <Loader2
                  className="size-4 motion-safe:animate-spin"
                  aria-hidden="true"
                />
                Ищем ответ…
              </p>
            </section>
          )}
        </div>
      </div>
      <form
        className="grid shrink-0 gap-2 px-4 pt-2 pb-3 sm:px-6 lg:pb-6"
        onSubmit={submit}
      >
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-end gap-2 rounded-3xl border bg-surface-card p-2 shadow-card focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
          <label htmlFor="assistant-question" className="sr-only">
            Ваш вопрос
          </label>
          <Textarea
            ref={input}
            id="assistant-question"
            rows={1}
            value={pending ? "" : question}
            onChange={(event) => edit(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault()
                if (!pending && !event.repeat)
                  event.currentTarget.form?.requestSubmit()
              }
            }}
            maxLength={questionLimit}
            required
            readOnly={pending || historyBusy}
            placeholder={
              dialog.length
                ? "Задайте уточняющий вопрос"
                : "Напишите сообщение…"
            }
            className="max-h-32 min-h-11 flex-1 border-0 bg-transparent py-2.5 focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent"
          />
          <Button
            type="submit"
            disabled={!question.trim() || pending || historyBusy}
            aria-label={retry ? "Повторить" : "Спросить"}
            size="icon"
            className="size-11 rounded-full"
          >
            {retry ? (
              <RotateCcw className="size-5" aria-hidden="true" />
            ) : (
              <ArrowUp className="size-6" aria-hidden="true" />
            )}
          </Button>
        </div>
        <p className="text-center text-xs leading-relaxed text-muted-foreground">
          История сохраняется в вашем аккаунте. Вопрос, контекст и разрешённые
          записи передаются модели через Timeweb.{" "}
          <Link
            href="/settings"
            prefetch={false}
            className="text-primary underline underline-offset-4"
          >
            Настройки доступа
          </Link>
        </p>
      </form>
    </>
  )
}
