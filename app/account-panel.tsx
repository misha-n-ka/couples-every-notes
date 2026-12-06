"use client"

import { useRef, useState, useSyncExternalStore } from "react"
import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"

export const sessionChannel = "couples-session"

export function notifySessionChange() {
  if (typeof BroadcastChannel === "undefined") return
  const channel = new BroadcastChannel(sessionChannel)
  channel.postMessage("recheck")
  channel.close()
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )
  const isDark = mounted && resolvedTheme === "dark"

  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-11 rounded-full"
      aria-label={isDark ? "Включить светлую тему" : "Включить тёмную тему"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  )
}

export function YandexSignIn({ sessionView }: { sessionView?: string }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const pending = useRef(false)

  async function signIn() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setFailed(false)
    try {
      const response = await fetch(
        sessionView ? "/api/auth/link-social" : "/api/auth/sign-in/social",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(sessionView ? { "X-Session-View": sessionView } : {}),
          },
          body: "{}",
          cache: "no-store",
        }
      )
      if (!response.ok) throw new Error("OAUTH_UNAVAILABLE")
      const result: { url?: unknown } = await response.json()
      if (typeof result.url !== "string") throw new Error("OAUTH_UNAVAILABLE")
      const destination = new URL(result.url)
      if (
        destination.origin !== "https://oauth.yandex.com" ||
        destination.pathname !== "/authorize"
      ) {
        throw new Error("OAUTH_UNAVAILABLE")
      }
      notifySessionChange()
      window.location.assign(destination.href)
    } catch {
      pending.current = false
      setBusy(false)
      setFailed(true)
    }
  }

  return (
    <div className="grid gap-3">
      <Button onClick={signIn} disabled={busy} className="min-h-11">
        {busy
          ? "Переходим в Яндекс…"
          : sessionView
            ? "Привязать Яндекс ID"
            : "Войти через Яндекс"}
      </Button>
      {failed && (
        <p role="alert" className="text-destructive">
          Не удалось открыть вход через Яндекс. Попробуйте ещё раз.
        </p>
      )}
    </div>
  )
}

export function AccountPanel({ initialMessage }: { initialMessage?: string }) {
  return (
    <main className="phase-two-controls mx-auto grid min-h-dvh w-full max-w-lg content-center gap-4 px-4 py-8">
      <div className="justify-self-end">
        <ThemeToggle />
      </div>
      <Card className="min-w-0 text-base [--card-spacing:1.5rem]">
        <CardHeader>
          <h1 className="text-[1.75rem]/9 font-semibold">Вход</h1>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p>
            Войдите через Яндекс ID, чтобы открыть свои заметки. При первом
            входе аккаунт создастся автоматически.
          </p>
          {initialMessage && <p role="status">{initialMessage}</p>}
          <YandexSignIn />
        </CardContent>
      </Card>
    </main>
  )
}
