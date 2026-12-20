"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"

import { YandexSignIn, notifySessionChange } from "@/app/account-panel"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

type Invitation =
  | { state: "loading" }
  | { state: "login"; token: string; failed: boolean }
  | { state: "error"; message: string; retry?: string }
  | {
      state: "confirm"
      token: string
      view: string
      inviterName: string
      recipientName: string
    }

const expired = "Ссылка больше не действует. Попросите новую."
const changed =
  "Аккаунт изменился. Проверьте данные и подтвердите приглашение снова."

function request(action: "preview" | "accept", token: string, view: string) {
  return fetch(`/api/pair/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Session-View": view },
    body: JSON.stringify({ token }),
    cache: "no-store",
  })
}

async function failure(response: Response, token: string): Promise<Invitation> {
  if (response.status === 404) return { state: "error", message: expired }
  if (
    response.status === 409 &&
    (await response.json()).code === "ALREADY_PAIRED"
  )
    return { state: "error", message: "У вас уже есть общее пространство." }
  if (response.status === 401 || response.status === 409)
    return { state: "error", message: changed, retry: token }
  return {
    state: "error",
    message: "Не удалось проверить приглашение.",
    retry: token,
  }
}

async function preview(token: string, failed = false): Promise<Invitation> {
  try {
    const session = await fetch("/api/auth/get-session", { cache: "no-store" })
    if (!session.ok) throw new Error("SESSION_UNAVAILABLE")
    const identity: { signedIn: boolean; sessionView?: string } =
      await session.json()
    if (!identity.signedIn || !identity.sessionView)
      return { state: "login", token, failed }
    const view = identity.sessionView
    const response = await request("preview", token, view)
    if (!response.ok || response.headers.get("X-Session-View") !== view)
      return await failure(response, token)
    const {
      inviterName,
      recipientName,
    }: { inviterName: string; recipientName: string } = await response.json()
    return { state: "confirm", token, view, inviterName, recipientName }
  } catch {
    return {
      state: "error",
      message: "Не удалось проверить приглашение.",
      retry: token,
    }
  }
}

async function openInvitation(): Promise<Invitation> {
  const params = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.slice(1))
  window.history.replaceState(null, "", "/pair/accept")
  let token = hash.size === 1 ? hash.get("token") : null
  if (params.get("resume") === "1" && !hash.size) {
    try {
      token = sessionStorage.getItem("pair-invitation")
      sessionStorage.removeItem("pair-invitation")
    } catch {
      return { state: "error", message: "Откройте исходную ссылку ещё раз." }
    }
  }
  if (!token || !/^[a-f\d]{64}$/u.test(token))
    return { state: "error", message: expired }
  return preview(token, params.get("error") === "oauth")
}

export default function AcceptPairInvitationPage() {
  const [invite, setInvite] = useState<Invitation>({ state: "loading" })
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)

  useEffect(() => {
    let active = true
    // Following a second invitation in the same tab can be a fragment-only navigation.
    function reopen() {
      if (location.hash) location.reload()
    }
    window.addEventListener("hashchange", reopen)
    queueMicrotask(async () => {
      if (!active) return
      const result = await openInvitation()
      if (active) setInvite(result)
    })
    return () => {
      window.removeEventListener("hashchange", reopen)
      active = false
    }
  }, [])

  async function accept() {
    if (invite.state !== "confirm" || pending.current) return
    pending.current = true
    setBusy(true)
    try {
      // Consent belongs to the account shown in the dialog, even after a tab switch.
      const response = await request("accept", invite.token, invite.view)
      if (
        !response.ok ||
        response.headers.get("X-Session-View") !== invite.view
      ) {
        setInvite(await failure(response, invite.token))
        return
      }
      notifySessionChange()
      window.location.replace("/?section=shared")
    } catch {
      setInvite({
        state: "error",
        message:
          "Ответ не получен. Проверьте раздел «Общее» перед повторной попыткой.",
        retry: invite.token,
      })
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  function cancel() {
    if (!pending.current) window.location.replace("/")
  }

  return (
    <main className="phase-two-controls grid min-h-dvh place-items-center p-4">
      {invite.state === "confirm" ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) cancel()
          }}
        >
          <DialogContent
            className="max-h-[90dvh] overflow-y-auto wrap-anywhere"
            showCloseButton={!busy}
          >
            <DialogHeader>
              <DialogTitle className="pr-7 leading-snug">
                Создать общее пространство?
              </DialogTitle>
              <DialogDescription>
                <bdi>{invite.inviterName}</bdi> приглашает вас в пару. Вы оба
                сможете создавать, изменять и удалять общие заметки. Личные
                заметки останутся видны только их авторам.
              </DialogDescription>
            </DialogHeader>
            <p>
              Вы вошли как <bdi>{invite.recipientName}</bdi>.
            </p>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={cancel}
              >
                Отмена
              </Button>
              <Button type="button" disabled={busy} onClick={accept}>
                {busy ? "Создаём…" : "Создать пространство"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : (
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Приглашение в пару</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            {invite.state === "loading" && (
              <p role="status">Проверяем приглашение…</p>
            )}
            {invite.state === "login" && (
              <>
                {invite.failed && (
                  <p role="alert">Вход не завершён. Попробуйте снова.</p>
                )}
                <p>
                  Войдите через Яндекс. После входа вы сможете принять
                  приглашение или отказаться.
                </p>
                <YandexSignIn invitationToken={invite.token} />
              </>
            )}
            {invite.state === "error" && (
              <>
                <p role="alert">{invite.message}</p>
                {invite.retry && (
                  <Button
                    onClick={async () => {
                      if (!invite.retry) return
                      setInvite({ state: "loading" })
                      setInvite(await preview(invite.retry))
                    }}
                  >
                    Проверить приглашение
                  </Button>
                )}
              </>
            )}
            {invite.state !== "loading" && (
              <Link
                href="/"
                prefetch={false}
                className={buttonVariants({ variant: "outline" })}
              >
                На главную
              </Link>
            )}
          </CardContent>
        </Card>
      )}
    </main>
  )
}
