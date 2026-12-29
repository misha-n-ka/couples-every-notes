"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"

async function send(sessionView: string, seen?: string) {
  return fetch("/api/pair/notification", {
    method: "POST",
    headers: {
      "X-Session-View": sessionView,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ seen }),
    cache: "no-store",
  })
}
export function PairNotice({
  sessionView,
  revision = 0,
}: {
  sessionView: string
  revision?: number
}) {
  const [id, setId] = useState<string>()
  useEffect(() => {
    if (id) return
    let active = true
    async function check() {
      if (document.visibilityState !== "visible") return
      try {
        const response = await send(sessionView)
        if (
          response.status !== 200 ||
          response.headers.get("X-Session-View") !== sessionView
        )
          return
        const notice: { id: string } = await response.json()
        if (active && document.visibilityState === "visible") setId(notice.id)
      } catch {
        // Неподтверждённое сообщение останется доступно при следующем посещении.
      }
    }
    const timer = window.setTimeout(check, 0)
    window.addEventListener("focus", check)
    document.addEventListener("visibilitychange", check)
    return () => {
      active = false
      window.clearTimeout(timer)
      window.removeEventListener("focus", check)
      document.removeEventListener("visibilitychange", check)
    }
  }, [sessionView, id, revision])
  useEffect(() => {
    if (!id) return
    function acknowledge() {
      if (document.visibilityState === "visible")
        void send(sessionView, id).catch(() =>
          console.warn("PAIR_NOTICE_ACK_FAILED")
        )
    }
    const frame = requestAnimationFrame(acknowledge)
    document.addEventListener("visibilitychange", acknowledge)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener("visibilitychange", acknowledge)
    }
  }, [id, sessionView])
  if (!id) return null
  return (
    <div className="mx-auto flex max-w-xl items-center gap-3 rounded-xl border bg-card p-3">
      <p role="status">
        Общее пространство закрыто. Все общие заметки и события сохранены в
        разделе «Моё».
      </p>
      <Button variant="ghost" onClick={() => setId(undefined)}>
        Закрыть
      </Button>
    </div>
  )
}
