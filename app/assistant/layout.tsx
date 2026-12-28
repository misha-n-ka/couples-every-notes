"use client"

import { useEffect, useState, type ReactNode } from "react"
import { flushSync } from "react-dom"

import { clearLegacyAssistantDialog } from "@/lib/assistant"
import { sessionChannel } from "../account-panel"
import { ReloadSession } from "../session-error"

export default function AssistantLayout({ children }: { children: ReactNode }) {
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    // Не оставляем вопрос или текст источника в снимке страницы при уходе.
    function hide() {
      flushSync(() => setExpired(true))
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload()
    }

    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(sessionChannel)
    channel?.addEventListener("message", () => {
      clearLegacyAssistantDialog()
      hide()
    })
    window.addEventListener("pagehide", hide)
    window.addEventListener("pageshow", restore)
    return () => {
      channel?.close()
      window.removeEventListener("pagehide", hide)
      window.removeEventListener("pageshow", restore)
    }
  }, [])

  return expired ? (
    <main className="mx-auto max-w-xl p-6">
      <ReloadSession />
    </main>
  ) : (
    children
  )
}
