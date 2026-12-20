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
import { Input } from "@/components/ui/input"
import { invitationToken, pastedInvitationToken } from "@/lib/invitation-link"

type Invitation =
  | { state: "loading" }
  | { state: "own" }
  | { state: "incomplete"; message: string }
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
  if (response.status === 404 || response.status === 409) {
    const { code }: { code: string } = await response.json()
    if (code === "INVITE_UNAVAILABLE")
      return { state: "error", message: expired }
    if (code === "OWN_INVITATION") return { state: "own" }
    if (code === "ALREADY_PAIRED")
      return { state: "error", message: "У вас уже есть общее пространство." }
    if (code === "SESSION_CHANGED")
      return { state: "error", message: changed, retry: token }
  }
  if (response.status === 401)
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
  const hash = window.location.hash
  const backFromLogin = window.history.state?.pairLogin === true && !hash
  window.history.replaceState(null, "", "/pair/accept")
  const resume = backFromLogin || (params.get("resume") === "1" && !hash)
  let token = invitationToken(hash)
  if (resume) {
    try {
      token = sessionStorage.getItem("pair-invitation")
      sessionStorage.removeItem("pair-invitation")
    } catch {
      token = null
    }
  }
  if (!token || !/^[a-f\d]{64}$/u.test(token))
    return {
      state: "incomplete",
      message: resume
        ? "После входа не удалось восстановить приглашение."
        : "Ссылка открылась не полностью.",
    }
  return preview(token, backFromLogin || params.get("error") === "oauth")
}

export default function AcceptPairInvitationPage() {
  const [invite, setInvite] = useState<Invitation>({ state: "loading" })
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const linkInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    // Following a second invitation in the same tab can be a fragment-only navigation.
    function reopen() {
      if (location.hash) location.reload()
    }
    function restore(event: PageTransitionEvent) {
      // Safari can restore the disabled sign-in button from its back/forward cache.
      if (event.persisted && history.state?.pairLogin) location.reload()
    }
    window.addEventListener("hashchange", reopen)
    window.addEventListener("pageshow", restore)
    queueMicrotask(async () => {
      if (!active) return
      const result = await openInvitation()
      if (active) setInvite(result)
    })
    return () => {
      window.removeEventListener("hashchange", reopen)
      window.removeEventListener("pageshow", restore)
      active = false
    }
  }, [])

  async function recoverInvitation() {
    const token = pastedInvitationToken(
      linkInput.current?.value ?? "",
      window.location.origin
    )
    if (!token) {
      setInvite({
        state: "incomplete",
        message: "Не удалось распознать ссылку на приглашение.",
      })
      return
    }
    setInvite({ state: "loading" })
    setInvite(await preview(token))
  }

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
            {invite.state === "own" && (
              <p role="status">
                Вы открыли свою ссылку. Принять приглашение может только другой
                человек. Ссылка по-прежнему действует для партнёра.
              </p>
            )}
            {invite.state === "incomplete" && (
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  void recoverInvitation()
                }}
              >
                <p role="alert">{invite.message}</p>
                <label htmlFor="invitation-link">
                  Скопируйте всю ссылку из сообщения, включая часть после #, и
                  вставьте её сюда.
                </label>
                <Input
                  id="invitation-link"
                  ref={linkInput}
                  type="url"
                  autoComplete="off"
                  required
                />
                <Button type="submit">Проверить приглашение</Button>
              </form>
            )}
            {invite.state === "login" && (
              <>
                {invite.failed && (
                  <p role="alert">Вход не завершён. Попробуйте снова.</p>
                )}
                <p>
                  Войдите через Яндекс в этой вкладке. После входа проверьте
                  имена и нажмите «Создать пространство».
                </p>
                <YandexSignIn invitationToken={invite.token} />
                <p className="text-sm text-muted-foreground">
                  Если перейти на главную, приглашение останется без ответа. Вы
                  сможете открыть ссылку снова.
                </p>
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
