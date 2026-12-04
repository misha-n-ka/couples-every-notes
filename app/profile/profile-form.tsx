"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { flushSync } from "react-dom"

import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { displayNameLimit, normalizeDisplayName } from "@/lib/display-name"
import { sessionChannel } from "../account-panel"

const endpoint = "/api/profile"
const invalidName = `Введите имя длиной до ${displayNameLimit} символов`

async function readName(response: Response, sessionView: string) {
  const currentView = response.headers.get("X-Session-View")
  if (
    response.status === 401 ||
    response.status === 409 ||
    (currentView && currentView !== sessionView)
  ) {
    window.location.replace("/?account=expired")
    return null
  }
  if (!response.ok || currentView !== sessionView)
    throw new Error("PROFILE_UNAVAILABLE")

  const result: { name?: unknown } = await response.json()
  if (typeof result.name !== "string") throw new Error("PROFILE_UNAVAILABLE")
  return result.name
}

export function ProfileForm({ sessionView }: { sessionView: string }) {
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
        const currentName = await readName(response, sessionView)
        if (
          currentName === null ||
          controller.signal.aborted ||
          generation.current !== started
        )
          return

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
    window.addEventListener("focus", recheck)
    window.addEventListener("pageshow", recheck)
    window.addEventListener("pagehide", hide)
    return () => {
      invalidate()
      channel?.close()
      window.removeEventListener("focus", recheck)
      window.removeEventListener("pageshow", recheck)
      window.removeEventListener("pagehide", hide)
    }
  }, [sessionView, loadAttempt])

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
      const updated = await readName(response, sessionView)
      if (updated === null || started !== generation.current) return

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

  if (loadState === "loading") return <p role="status">Загружаем профиль…</p>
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
