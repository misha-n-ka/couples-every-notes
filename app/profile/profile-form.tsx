"use client"

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { flushSync } from "react-dom"

import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { displayNameLimit, normalizeDisplayName } from "@/lib/display-name"
import { sessionChannel, YandexSignIn } from "../account-panel"
import {
  getSessionIssue,
  ReloadSession,
  showSessionError,
} from "../session-error"
import { ProfileSignOut } from "./sign-out"

const endpoint = "/api/profile"
const invalidName = `Введите имя длиной до ${displayNameLimit} символов`

async function readName(response: Response, sessionView: string) {
  if (!response.ok || response.headers.get("X-Session-View") !== sessionView)
    throw new Error("PROFILE_UNAVAILABLE")

  const result: { name?: unknown } = await response.json()
  if (typeof result.name !== "string") throw new Error("PROFILE_UNAVAILABLE")
  return result.name
}

export function ProfileForm({ sessionView }: { sessionView: string }) {
  const [reloadRequired, setReloadRequired] = useState(false)
  const onMismatch = useCallback(() => {
    setReloadRequired(true)
    showSessionError("invalid")
  }, [])
  if (reloadRequired) return <ReloadSession />

  return (
    <div className="grid gap-6">
      <DisplayNameForm sessionView={sessionView} onMismatch={onMismatch} />
      <YandexSignIn sessionView={sessionView} />
      <ProfileSignOut sessionView={sessionView} onMismatch={onMismatch} />
    </div>
  )
}

function DisplayNameForm({
  sessionView,
  onMismatch,
}: {
  sessionView: string
  onMismatch: () => void
}) {
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">(
    "loading"
  )
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [savedName, setSavedName] = useState("")
  const [name, setName] = useState<string | null>(null)
  const [nameError, setNameError] = useState("")
  const [saveState, setSaveState] = useState<"saved" | "failed" | null>(null)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const generation = useRef(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let request: AbortController | undefined

    async function load() {
      request?.abort()
      const controller = new AbortController()
      request = controller
      const started = ++generation.current
      try {
        const response = await fetch(endpoint, {
          cache: "no-store",
          signal: controller.signal,
        })
        if (controller.signal.aborted || generation.current !== started) return
        if (getSessionIssue(response, sessionView) === "invalid") {
          onMismatch()
          return
        }
        const currentName = await readName(response, sessionView)
        if (controller.signal.aborted || generation.current !== started) return

        setSavedName(currentName)
        setName((draft) => draft ?? currentName)
        setLoadState("ready")
      } catch {
        if (!controller.signal.aborted && generation.current === started)
          setLoadState("failed")
      }
    }

    function recheck() {
      setLoadState("loading")
      void load()
    }

    function restore(event: PageTransitionEvent) {
      if (event.persisted) recheck()
    }

    function invalidate() {
      generation.current++
      request?.abort()
    }

    function hide() {
      invalidate()
      flushSync(() => setLoadState("loading"))
    }

    void load()
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(sessionChannel)
    channel?.addEventListener("message", recheck)
    window.addEventListener("pageshow", restore)
    window.addEventListener("pagehide", hide)
    return () => {
      invalidate()
      channel?.close()
      window.removeEventListener("pageshow", restore)
      window.removeEventListener("pagehide", hide)
    }
  }, [sessionView, loadAttempt, onMismatch])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || loadState !== "ready") return

    const normalized = normalizeDisplayName(name)
    setSaveState(null)
    if (!normalized) {
      setNameError(invalidName)
      input.current?.focus()
      return
    }
    if (normalized === savedName) return

    const started = generation.current
    pending.current = true
    setBusy(true)
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Session-View": sessionView,
        },
        body: JSON.stringify({ name: normalized }),
        cache: "no-store",
      })
      if (started !== generation.current) return
      const sessionIssue = getSessionIssue(response, sessionView)
      if (sessionIssue === "invalid") {
        onMismatch()
        return
      }
      if (sessionIssue === "unavailable") {
        showSessionError(sessionIssue)
        return
      }
      const updated = await readName(response, sessionView)
      if (started !== generation.current) return

      setSavedName(updated)
      setName(updated)
      setSaveState("saved")
    } catch {
      if (started === generation.current) setSaveState("failed")
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  if (loadState === "loading") {
    return (
      <div role="status" className="grid gap-4" aria-label="Загружаем профиль…">
        <div className="grid gap-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-8 w-full max-w-xs rounded-2xl" />
        </div>
        <Skeleton className="h-8 w-36 rounded-xl" />
      </div>
    )
  }
  if (loadState === "failed") {
    return (
      <div className="grid gap-3">
        <p role="alert" className="text-destructive">
          Не удалось загрузить профиль.
        </p>
        <Button
          variant="outline"
          className="justify-self-start"
          onClick={() => {
            setLoadState("loading")
            setLoadAttempt((attempt) => attempt + 1)
          }}
        >
          Повторить
        </Button>
      </div>
    )
  }

  return (
    <form noValidate className="grid gap-4" onSubmit={save}>
      <Field className="gap-2">
        <FieldLabel htmlFor="profile-name">Имя пользователя</FieldLabel>
        <Input
          ref={input}
          id="profile-name"
          autoComplete="nickname"
          required
          maxLength={displayNameLimit}
          readOnly={busy}
          value={name ?? ""}
          onChange={(event) => {
            setName(event.currentTarget.value)
            setNameError("")
            setSaveState(null)
          }}
          aria-invalid={Boolean(nameError)}
          aria-describedby={nameError ? "profile-name-error" : undefined}
        />
        {nameError && (
          <FieldError id="profile-name-error">{nameError}</FieldError>
        )}
      </Field>
      <Button type="submit" className="justify-self-start" disabled={busy}>
        {busy ? "Сохраняем…" : "Сохранить имя"}
      </Button>
      {saveState === "saved" && <p role="status">Имя сохранено.</p>}
      {saveState === "failed" && (
        <p role="alert" className="text-destructive">
          Не удалось сохранить имя. Попробуйте ещё раз.
        </p>
      )}
    </form>
  )
}
