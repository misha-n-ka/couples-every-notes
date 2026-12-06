"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"

import { notifySessionChange } from "@/app/account-panel"
import { getSessionIssue, showSessionError } from "@/app/session-error"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

const reopenInvitation = "Откройте исходную ссылку из письма ещё раз."

export default function AcceptPairInvitationPage() {
  const [token, setToken] = useState<string | null>()
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const pending = useRef(false)

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      const value = new URLSearchParams(window.location.hash.slice(1)).get(
        "token"
      )
      window.history.replaceState(null, "", "/pair/accept")
      setToken(value && /^[a-f\d]{64}$/u.test(value) ? value : null)
    })
    return () => {
      active = false
    }
  }, [])

  async function accept() {
    if (!token || pending.current) return
    pending.current = true
    setBusy(true)
    setMessage("")
    try {
      const session = await fetch("/api/auth/get-session", {
        cache: "no-store",
      })
      if (!session.ok) {
        showSessionError("unavailable", reopenInvitation)
        return
      }
      const identity: { signedIn?: boolean; sessionView?: string } =
        await session.json()
      if (!identity.signedIn || !identity.sessionView) {
        showSessionError(
          "invalid",
          "Войдите с подтверждённым адресом, на который пришло приглашение."
        )
        return
      }

      const response = await fetch("/api/pair/accept", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Session-View": identity.sessionView,
        },
        body: JSON.stringify({ token }),
        cache: "no-store",
      })
      const sessionIssue = getSessionIssue(response, identity.sessionView)
      if (sessionIssue) {
        showSessionError(sessionIssue, reopenInvitation)
      } else if (
        response.ok &&
        response.headers.get("X-Session-View") === identity.sessionView
      ) {
        setAccepted(true)
        setToken(null)
        notifySessionChange()
      } else if (response.status === 404) {
        setMessage(
          "Приглашение недоступно для этого аккаунта. Проверьте адрес входа или попросите новое приглашение."
        )
      } else {
        throw new Error("Invitation acceptance failed")
      }
    } catch {
      setMessage("Не удалось связаться с сервером. Попробуйте снова.")
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <main className="phase-two-controls grid min-h-dvh place-items-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Приглашение в пару</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {accepted ? (
            <>
              <p role="status">Вы подключились к общему пространству.</p>
              <Link href="/" prefetch={false} className={buttonVariants()}>
                Перейти на Главную
              </Link>
            </>
          ) : token ? (
            <>
              <p>
                Войдите под адресом из приглашения и вернитесь на эту страницу.
              </p>
              {message && (
                <p role="alert" className="text-destructive">
                  {message}
                </p>
              )}
              <Button type="button" disabled={busy} onClick={accept}>
                {busy ? "Подключаем…" : "Принять приглашение"}
              </Button>
              <Link
                href="/"
                prefetch={false}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: "outline" })}
              >
                Открыть вход в новой вкладке
              </Link>
            </>
          ) : (
            <p role="status">
              {token === undefined
                ? "Загружаем приглашение…"
                : "Откройте ссылку приглашения из письма."}
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
