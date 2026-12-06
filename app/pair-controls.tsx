"use client"

import { useRef, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

import type { PairStatus } from "@/lib/server/pair"

import { getSessionIssue, showSessionError } from "./session-error"

export type { PairStatus }

export function PairControls({
  status,
  sessionView,
  getGeneration,
  onChange,
  onMismatch,
}: {
  status: PairStatus
  sessionView: string
  getGeneration: () => number
  onChange: () => void
  onMismatch: () => void
}) {
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const pending = useRef(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setMessage(undefined)
    const started = getGeneration()

    try {
      const response = await fetch("/api/pair/invite", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Session-View": sessionView,
        },
        body: JSON.stringify({ email }),
        cache: "no-store",
      })
      if (getGeneration() !== started) return
      const sessionIssue = getSessionIssue(response, sessionView)
      if (sessionIssue === "invalid") {
        onMismatch()
        return
      }
      if (sessionIssue === "unavailable") {
        showSessionError(sessionIssue)
        return
      }
      const result: { code?: string } = await response.json()
      if (getGeneration() !== started) return

      if (response.ok && response.headers.get("X-Session-View") === sessionView) {
        setMessage({
          ok: true,
          text: "Запрос принят. Ссылка из письма действует 24 часа.",
        })
        onChange()
      } else if (result.code === "PAIR_SELF_INVITE") {
        setMessage({ ok: false, text: "Введите адрес партнёра." })
      } else if (result.code === "PAIR_FULL") {
        onChange()
      } else {
        setMessage({
          ok: false,
          text: "Не удалось подготовить приглашение. Проверьте адрес и попробуйте снова.",
        })
      }
    } catch {
      if (getGeneration() === started) {
        setMessage({
          ok: false,
          text: "Не удалось связаться с сервером. Проверьте, пришло ли приглашение, прежде чем отправлять его повторно.",
        })
      }
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Общее пространство</CardTitle>
      </CardHeader>
      <CardContent>
        {status.canInvite ? (
          <form onSubmit={submit} className="grid max-w-md gap-4">
            {status.pair && (
              <p className="text-muted-foreground">
                Пара подключится после принятия приглашения.
              </p>
            )}
            <Field className="gap-2">
              <FieldLabel htmlFor="pair-email">
                Электронная почта партнёра
              </FieldLabel>
              <Input
                id="pair-email"
                type="email"
                required
                maxLength={254}
                disabled={busy}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Button type="submit" disabled={busy} className="w-fit">
              {busy ? "Отправляем…" : "Пригласить партнёра"}
            </Button>
            {message && (
              <p
                role={message.ok ? "status" : "alert"}
                className={
                  message.ok ? "text-muted-foreground" : "text-destructive"
                }
              >
                {message.text}
              </p>
            )}
          </form>
        ) : (
          <p className="text-muted-foreground">
            {status.pair?.hasPartner
              ? "Партнёр подключён."
              : "Чтобы подключиться к паре, примите приглашение владельца."}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
