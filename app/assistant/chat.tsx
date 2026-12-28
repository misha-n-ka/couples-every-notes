"use client"

import Link from "next/link"
import { useEffect, useRef, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  questionLimit,
  type AssistantRequest,
  type AssistantResponse,
} from "@/lib/assistant"
import { getSessionIssue, ReloadSession } from "../session-error"

const example = "Куда сходить на творческое свидание?"
const unavailable = "Не удалось получить ответ. Попробуйте ещё раз."
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

function validResult(
  value: Partial<AssistantResponse> | null
): value is AssistantResponse {
  return (
    typeof value?.answer === "string" &&
    typeof value.partial === "boolean" &&
    typeof value.empty === "boolean" &&
    Array.isArray(value.sources) &&
    value.sources.every(
      (source) =>
        typeof source?.id === "string" &&
        uuid.test(source.id) &&
        typeof source.title === "string"
    )
  )
}

export function AssistantChat({ sessionView }: { sessionView: string }) {
  const [question, setQuestion] = useState("")
  const [result, setResult] = useState<AssistantResponse | null>(null)
  const [pending, setPending] = useState(false)
  const [expired, setExpired] = useState(false)
  const [error, setError] = useState("")
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  function edit(value: string) {
    setQuestion(value)
    setResult(null)
    setError("")
  }

  async function ask() {
    const value = question.trim()
    if (!value || request.current || expired) return
    const controller = new AbortController()
    request.current = controller
    setResult(null)
    setError("")
    setPending(true)
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Session-View": sessionView,
        },
        body: JSON.stringify({ question: value } satisfies AssistantRequest),
        cache: "no-store",
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (getSessionIssue(response, sessionView) === "invalid") {
        setQuestion("")
        setExpired(true)
        return
      }
      if (!response.ok) {
        const retryAfter = response.headers.get("Retry-After")
        if (response.status === 409)
          setError("Доступные записи изменились. Повторите вопрос.")
        else if (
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
      setResult(body)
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
    void ask()
  }

  if (expired) return <ReloadSession />

  return (
    <div className="grid min-w-0 gap-6">
      <p className="text-sm leading-relaxed text-muted-foreground">
        Для ответа ассистент передаёт вопрос и разрешённые записи поставщику
        модели через Timeweb. Выбрать категории можно в{" "}
        <Link
          href="/settings"
          prefetch={false}
          className="text-primary underline underline-offset-4"
        >
          настройках
        </Link>
        .
      </p>
      <form className="grid min-w-0 gap-3" onSubmit={submit}>
        <label htmlFor="assistant-question" className="font-medium">
          Ваш вопрос
        </label>
        <Textarea
          id="assistant-question"
          value={question}
          onChange={(event) => edit(event.target.value)}
          maxLength={questionLimit}
          required
          disabled={pending}
          placeholder="Напишите вопрос"
          className="min-h-28"
        />
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-11 justify-self-start px-0 text-left whitespace-normal underline"
          disabled={pending}
          onClick={() => edit(example)}
        >
          {example}
        </Button>
        <Button
          type="submit"
          disabled={!question.trim() || pending}
          className="min-h-11 justify-self-start"
        >
          {error ? "Повторить" : "Спросить"}
        </Button>
      </form>
      {pending && <p role="status">Ищем ответ…</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div aria-live="polite">
        {result && (
          <section
            aria-label="Ответ ассистента"
            className="grid min-w-0 gap-3 border-t pt-5"
          >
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
              <div className="grid gap-2">
                <h2 className="font-semibold">Источники</h2>
                <ul className="grid gap-2">
                  {result.sources.map((source) => (
                    <li key={source.id} className="wrap-anywhere">
                      <Link
                        href={`/assistant/sources/${source.id}`}
                        prefetch={false}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline underline-offset-4"
                      >
                        {source.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
