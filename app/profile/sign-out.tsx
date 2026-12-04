"use client"

import { useRef, useState } from "react"
import { LogOut } from "lucide-react"

import { Button } from "@/components/ui/button"
import { notifySessionChange } from "../account-panel"

export function ProfileSignOut({ sessionView }: { sessionView: string }) {
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle")
  const pending = useRef(false)

  async function signOut() {
    if (pending.current) return
    pending.current = true
    setStatus("busy")

    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Session-View": sessionView,
        },
        body: "{}",
        cache: "no-store",
      })
      if (response.status === 401 || response.status === 409) {
        window.location.replace("/?account=expired")
        return
      }

      if (!response.ok) throw new Error("SIGN_OUT_FAILED")
      const result: unknown = await response.json()
      if (
        !result ||
        typeof result !== "object" ||
        !("ok" in result) ||
        result.ok !== true
      ) {
        throw new Error("SIGN_OUT_FAILED")
      }

      notifySessionChange()
      window.location.replace("/")
    } catch {
      pending.current = false
      setStatus("failed")
    }
  }

  return (
    <div className="grid gap-3 border-t border-border-default pt-4">
      <Button
        type="button"
        variant="outline"
        className="justify-self-start"
        disabled={status === "busy"}
        onClick={signOut}
      >
        <LogOut aria-hidden="true" />
        {status === "busy" ? "Выходим…" : "Выйти из аккаунта"}
      </Button>
      {status === "failed" && (
        <p role="alert" className="text-destructive">
          Не удалось выйти из аккаунта. Попробуйте ещё раз.
        </p>
      )}
    </div>
  )
}
