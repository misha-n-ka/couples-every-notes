"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog"
import type { PairStatus } from "@/lib/server/pair"
import { notifySessionChange } from "../account-panel"
import { getSessionIssue, ReloadSession } from "../session-error"

export function LeavePair({ sessionView }: { sessionView: string }) {
  const [pair, setPair] = useState<PairStatus["pair"]>(null)
  const [confirm, setConfirm] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [expired, setExpired] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [done, setDone] = useState(false)
  useEffect(() => {
    let controller: AbortController
    async function load() {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      try {
        const response = await fetch("/api/pair", { cache: "no-store", signal })
        if (signal.aborted) return
        if (getSessionIssue(response, sessionView) === "invalid") {
          setExpired(true)
          return
        }
        if (
          !response.ok ||
          response.headers.get("X-Session-View") !== sessionView
        )
          throw new Error("PAIR_UNAVAILABLE")
        const data: PairStatus = await response.json()
        if (signal.aborted) return
        setPair(data.pair)
        setConfirm((previous) =>
          previous === data.pair?.id ? previous : undefined
        )
        setError("")
      } catch {
        if (!signal.aborted)
          setError("Не удалось проверить общее пространство.")
      }
    }
    void load()
    window.addEventListener("focus", load)
    window.addEventListener("pageshow", load)
    return () => {
      controller.abort()
      window.removeEventListener("focus", load)
      window.removeEventListener("pageshow", load)
    }
  }, [sessionView, attempt])
  async function leave() {
    if (!confirm || busy) return
    setBusy(true)
    try {
      const response = await fetch("/api/pair/leave", {
        method: "POST",
        headers: {
          "X-Session-View": sessionView,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ pairId: confirm }),
      })
      if (getSessionIssue(response, sessionView) === "invalid") {
        setExpired(true)
        return
      }
      if (response.status === 409) {
        setConfirm(undefined)
        setAttempt((v) => v + 1)
        return
      }
      if (
        !response.ok ||
        response.headers.get("X-Session-View") !== sessionView
      )
        throw new Error("LEAVE_FAILED")
      setPair(null)
      setConfirm(undefined)
      setDone(true)
      setAttempt((v) => v + 1)
      notifySessionChange()
    } catch {
      setError(
        "Не удалось подтвердить выход. Проверьте состояние пары и повторите попытку."
      )
    } finally {
      setBusy(false)
    }
  }
  if (expired) return <ReloadSession />
  if (!pair && !error)
    return done ? (
      <p role="status">Вы вышли из пары. Общие записи сохранены в «Моём».</p>
    ) : null
  return (
    <section className="grid justify-items-start gap-3 border-t pt-5">
      <h2 className="font-medium">Общее пространство</h2>
      {error && !confirm && (
        <>
          <p role="alert">{error}</p>
          <Button variant="outline" onClick={() => setAttempt((v) => v + 1)}>
            Обновить
          </Button>
        </>
      )}
      {pair && (
        <>
          <p className="max-w-full wrap-anywhere">
            Партнёр — {pair.partnerName}
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setError("")
              setConfirm(pair.id)
            }}
          >
            Выйти из пары
          </Button>
          <AlertDialog
            open={confirm === pair.id}
            onOpenChange={(open) => {
              if (!open && !busy) setConfirm(undefined)
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Выйти из пары?</AlertDialogTitle>
                <AlertDialogDescription>
                  Общее пространство закроется для обоих. Каждый получит личные
                  копии общих заметок и событий. Ваши личные и секретные записи
                  останутся без изменений. История чата сохранится, но ассистент
                  начнёт разговор заново. Доступ AI к общим записям отключится.
                </AlertDialogDescription>
              </AlertDialogHeader>
              {error && <p role="alert">{error}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>Отмена</AlertDialogCancel>
                <Button variant="destructive" disabled={busy} onClick={leave}>
                  {busy ? "Выходим…" : "Выйти из пары"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </section>
  )
}
