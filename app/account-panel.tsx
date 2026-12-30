"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"

import { Button } from "@/components/ui/button"
import { clearLegacyAssistantDialog } from "@/lib/assistant"
import { Brand } from "./brand"

export const sessionChannel = "couples-session"

export function notifySessionChange() {
  clearLegacyAssistantDialog()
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

function clearPendingInvitation() {
  try {
    sessionStorage.removeItem("pair-invitation")
  } catch {
    // Ordinary sign-in is still available when tab storage is blocked.
    return
  }
}

type SignInProps =
  | { sessionView?: string; invitationToken?: never }
  | { invitationToken: string; sessionView?: never }

export function YandexSignIn({ sessionView, invitationToken }: SignInProps) {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState("")
  const pending = useRef(false)

  async function signIn() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setFailure("")
    function fail(message: string) {
      pending.current = false
      setBusy(false)
      setFailure(message)
    }
    try {
      const response = await fetch(
        sessionView ? "/api/auth/link-social" : "/api/auth/sign-in/social",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(sessionView ? { "X-Session-View": sessionView } : {}),
          },
          body: invitationToken ? JSON.stringify({ returnTo: "pair" }) : "{}",
          cache: "no-store",
        }
      )
      if (response.status === 429) {
        fail(
          "Слишком много попыток входа. Подождите немного и попробуйте снова."
        )
        return
      }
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
      // Only this tab needs the invitation. Never include it in the OAuth request.
      if (invitationToken) {
        sessionStorage.setItem("pair-invitation", invitationToken)
        // Back from the provider returns to the cleaned URL without its fragment.
        window.history.replaceState({ pairLogin: true }, "")
      } else {
        // A fresh sign-in must not resume an abandoned invitation.
        clearPendingInvitation()
      }
      notifySessionChange()
      window.location.assign(destination.href)
    } catch {
      fail("Не удалось открыть вход через Яндекс. Попробуйте ещё раз.")
    }
  }

  return (
    <div className="grid gap-3">
      <Button
        onClick={signIn}
        disabled={busy}
        className="h-auto min-h-12 gap-3 rounded-full px-5 py-3"
      >
        <span
          aria-hidden="true"
          className="grid size-6 shrink-0 place-items-center rounded-full bg-white font-bold text-black"
        >
          Я
        </span>
        {busy
          ? "Переходим в Яндекс…"
          : sessionView
            ? "Привязать Яндекс ID"
            : "Войти через Яндекс"}
      </Button>
      {failure && (
        <p role="alert" className="text-destructive">
          {failure}
        </p>
      )}
    </div>
  )
}

export function AccountPanel({ initialMessage }: { initialMessage?: string }) {
  useEffect(() => {
    // Better Auth may fail before it can read the invitation's errorCallbackURL.
    if (new URLSearchParams(location.search).get("error") !== "oauth") return
    try {
      if (sessionStorage.getItem("pair-invitation")) {
        location.replace("/pair/accept?resume=1&error=oauth")
      }
    } catch {
      // Keep the standard login error if tab storage is unavailable.
      return
    }
  }, [])

  return (
    <main className="phase-two-controls mx-auto flex min-h-dvh max-w-7xl flex-col px-6 py-5 sm:px-10 lg:px-16 lg:py-8">
      <header className="flex items-center justify-between">
        <Brand />
        <ThemeToggle />
      </header>
      <div className="my-auto grid items-center gap-4 py-4 sm:gap-6 sm:py-8 lg:grid-cols-[.9fr_1.1fr] lg:gap-12 lg:py-14">
        <div className="mx-auto w-full max-w-md text-center lg:text-left">
          <h1 className="font-serif text-[clamp(2.25rem,12vw,3rem)] leading-none tracking-tight sm:text-6xl xl:text-7xl">
            Ваши планы <br />
            <em className="text-primary">на двоих</em>
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
            Сохраняйте личные идеи, делитесь желаниями и планируйте события
            вместе.
          </p>
          <section className="mx-auto mt-8 grid max-w-sm gap-3 lg:ml-0">
            <h2 className="text-lg font-semibold">Вход</h2>
            {initialMessage && (
              <p
                role="status"
                className="rounded-xl bg-secondary p-3 text-secondary-foreground"
              >
                {initialMessage}
              </p>
            )}
            <YandexSignIn />
            <p className="text-sm leading-5 text-muted-foreground">
              При первом входе аккаунт создастся автоматически.
            </p>
          </section>
        </div>
        <div
          aria-hidden="true"
          className="row-start-1 mx-auto aspect-[6/5] w-full max-w-[min(14rem,30svh)] bg-[url('/together.svg')] bg-contain bg-center bg-no-repeat sm:max-w-[min(18rem,30svh)] lg:col-start-2 lg:max-w-none"
        />
      </div>
    </main>
  )
}
