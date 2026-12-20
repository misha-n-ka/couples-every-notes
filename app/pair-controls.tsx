"use client"

import { useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

import type { PairStatus } from "@/lib/server/pair"
import { getSessionIssue, showSessionError } from "./session-error"

export type { PairStatus }

export function PairControls({
  status,
  checking,
  onCheck,
  sessionView,
  getGeneration,
  onChange,
  onMismatch,
}: {
  status: PairStatus
  checking: boolean
  onCheck: () => void
  sessionView: string
  getGeneration: () => number
  onChange: () => void
  onMismatch: () => void
}) {
  const [link, setLink] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const pending = useRef(false)

  async function createLink() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setLink("")
    setMessage("")
    const started = getGeneration()
    try {
      const response = await fetch("/api/pair/invite", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Session-View": sessionView,
        },
        body: "{}",
        cache: "no-store",
      })
      if (getGeneration() !== started) return
      const issue = getSessionIssue(response, sessionView)
      if (issue === "invalid") {
        onMismatch()
        return
      }
      if (issue === "unavailable") {
        showSessionError(issue)
        return
      }
      if (response.status === 409) {
        onChange()
        return
      }
      const result: { link?: unknown } = await response.json()
      if (getGeneration() !== started) return
      if (
        !response.ok ||
        response.headers.get("X-Session-View") !== sessionView ||
        typeof result.link !== "string"
      ) {
        throw new Error("Invitation link failed")
      }
      setLink(result.link)
      onChange()
    } catch {
      if (getGeneration() === started)
        setMessage("Не удалось создать ссылку. Попробуйте снова.")
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setMessage("Ссылка скопирована. Она действует 24 часа.")
    } catch {
      setMessage("Скопируйте ссылку из поля вручную. Она действует 24 часа.")
    }
  }

  return (
    <Card>
      <CardContent className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-x-8">
        <div className="grid gap-2">
          <CardTitle className="text-xl font-semibold">
            Общее пространство
          </CardTitle>
          {status.pair ? (
            <p>Общие заметки доступны обоим участникам.</p>
          ) : (
            <p>
              Ссылка действует 24 часа. Отправьте её только партнёру. В пару
              вступит тот, кто первым подтвердит приглашение.
            </p>
          )}
          {!status.pair && status.hasInvitation && (
            <>
              <p role="status">
                Ждём подтверждения. Партнёру нужно войти через Яндекс и нажать
                «Создать пространство».
              </p>
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                disabled={checking || busy}
                onClick={onCheck}
              >
                {checking ? "Проверяем…" : "Проверить статус"}
              </Button>
              <p className="text-sm text-muted-foreground">
                Новая ссылка отменит предыдущую.
              </p>
            </>
          )}
        </div>
        {!status.pair && (
          <Button
            type="button"
            disabled={busy || checking}
            onClick={createLink}
          >
            {busy
              ? "Создаём…"
              : status.hasInvitation
                ? "Создать новую ссылку"
                : "Создать ссылку"}
          </Button>
        )}
        {!status.pair && status.hasInvitation && link && (
          <div className="col-span-full grid min-w-0 gap-2 md:grid-cols-subgrid">
            <Input
              aria-label="Ссылка для приглашения"
              readOnly
              onFocus={(event) => event.currentTarget.select()}
              value={link}
              className="min-w-0"
            />
            <Button type="button" variant="outline" onClick={copyLink}>
              Скопировать ссылку
            </Button>
          </div>
        )}
        {!status.pair && message && (!link || status.hasInvitation) && (
          <p role="status" className="col-span-full text-muted-foreground">
            {message}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
