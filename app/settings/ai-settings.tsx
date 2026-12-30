"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import {
  aiCategories,
  type AiCategory,
  type AiSettings as Settings,
} from "@/lib/ai-settings"
import { sessionChannel } from "../account-panel"
import {
  getSessionIssue,
  ReloadSession,
  showSessionError,
} from "../session-error"

const labels: Record<AiCategory, string> = {
  privateNotes: "Личные заметки",
  privateEvents: "Личные события",
  sharedNotes: "Общие заметки",
  sharedEvents: "Общие события",
}

export function AiSettings({ sessionView }: { sessionView: string }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [status, setStatus] = useState<
    "loading" | "ready" | "saving" | "failed" | "expired"
  >("loading")
  const pairId = useRef("none")
  const request = useRef<AbortController | null>(null)

  const sync = useCallback(
    (change?: Partial<Settings>) => {
      request.current?.abort()
      const controller = new AbortController()
      request.current = controller
      void fetch("/api/ai/settings", {
        method: change ? "PATCH" : "GET",
        headers: change
          ? {
              "Content-Type": "application/json",
              "X-Session-View": sessionView,
              "X-Pair-Id": pairId.current,
            }
          : undefined,
        body: JSON.stringify(change),
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (response) => {
          if (controller.signal.aborted) return
          if (getSessionIssue(response, sessionView) === "invalid") {
            setStatus("expired")
            showSessionError("invalid")
            return
          }
          if (
            !response.ok ||
            response.headers.get("X-Session-View") !== sessionView
          )
            throw new Error("AI_SETTINGS_UNAVAILABLE")
          const result: Settings = await response.json()
          if (controller.signal.aborted) return
          if (!aiCategories.every((key) => typeof result[key] === "boolean"))
            throw new Error("INVALID_AI_SETTINGS")
          if (!change)
            pairId.current = response.headers.get("X-Pair-Id") ?? "none"
          setSettings(result)
          setStatus("ready")
        })
        .catch(() => {
          if (!controller.signal.aborted) setStatus("failed")
        })
    },
    [sessionView]
  )

  useEffect(() => {
    function hide() {
      request.current?.abort()
      flushSync(() => {
        setSettings(null)
        setStatus("loading")
      })
    }
    function recheck() {
      hide()
      sync()
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) sync()
    }

    sync()
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(sessionChannel)
    channel?.addEventListener("message", recheck)
    window.addEventListener("focus", recheck)
    window.addEventListener("pagehide", hide)
    window.addEventListener("pageshow", restore)
    return () => {
      request.current?.abort()
      channel?.close()
      window.removeEventListener("focus", recheck)
      window.removeEventListener("pagehide", hide)
      window.removeEventListener("pageshow", restore)
    }
  }, [sync])

  if (status === "expired") return <ReloadSession />

  return (
    <fieldset className="grid gap-3 border-t pt-5">
      <legend className="font-medium">Доступ AI-ассистента</legend>
      <p className="text-sm text-muted-foreground">
        Для ответа ассистент может передать поставщику модели через Timeweb ваш
        вопрос, контекст диалога, названия и фрагменты описаний разрешённых
        записей, включая старые. Записи с расписанием относятся к событиям.
        Секретные записи исключены. Не указывайте чувствительные данные в
        вопросах и доступных ассистенту записях.
      </p>
      <p className="text-sm text-muted-foreground">
        Изменение категорий удалит вашу историю диалога. Партнёр может включить
        общие категории у себя. Запрет для отдельной общей записи действует для
        обоих.
      </p>
      {settings &&
        aiCategories.map((key) => (
          <label
            key={key}
            className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 hover:bg-muted"
          >
            {labels[key]}
            <Switch
              aria-label={labels[key]}
              checked={settings[key]}
              disabled={status === "saving"}
              onCheckedChange={(checked) => {
                setStatus("saving")
                sync({ [key]: checked })
              }}
            />
          </label>
        ))}
      {status === "loading" && <p role="status">Загружаем настройки…</p>}
      {status === "saving" && <p role="status">Сохраняем настройки…</p>}
      {status === "failed" && (
        <div className="grid justify-items-start gap-2">
          <p role="alert">
            {settings
              ? "Не удалось сохранить настройки. Проверьте текущий выбор."
              : "Не удалось загрузить настройки ассистента."}
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setSettings(null)
              setStatus("loading")
              sync()
            }}
          >
            Обновить настройки
          </Button>
        </div>
      )}
    </fieldset>
  )
}
