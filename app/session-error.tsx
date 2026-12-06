"use client"

import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { createToastManager, Toaster } from "@/components/ui/toast"

type SessionIssue = "invalid" | "unavailable"

const toasts = createToastManager()
const reloadMessage = "Перезагрузите страницу, чтобы продолжить."

export function getSessionIssue(response: Response, expectedView?: string) {
  const view = response.headers.get("X-Session-View")
  if (
    response.status === 401 ||
    (response.status === 409 && view === null) ||
    (expectedView && view && view !== expectedView)
  ) {
    return "invalid"
  }
  if (response.status === 503 && view === null) return "unavailable"
}

export function showSessionError(issue: SessionIssue, recovery?: string) {
  toasts.add({
    type: "error",
    title:
      issue === "invalid"
        ? "Сессия завершилась или изменилась"
        : "Не удалось проверить сессию",
    description: recovery ?? reloadMessage,
    actionProps: recovery
      ? undefined
      : { children: "Перезагрузить", onClick: () => window.location.reload() },
  })
}

export function SessionToaster({ children }: { children: ReactNode }) {
  return <Toaster toastManager={toasts}>{children}</Toaster>
}

export function ReloadSession() {
  return (
    <div className="grid justify-items-start gap-3">
      <p role="status">{reloadMessage}</p>
      <Button onClick={() => window.location.reload()}>
        Перезагрузить страницу
      </Button>
    </div>
  )
}
