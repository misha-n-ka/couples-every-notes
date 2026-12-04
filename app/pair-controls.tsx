"use client"

import { useRef, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

import type { PairStatus } from "@/lib/server/pair"

export type { PairStatus }

export function PairControls({
  status,
  sessionView,
  onChange,
  onMismatch,
}: {
  status: PairStatus
  sessionView: string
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
      const result: { code?: string } = await response.json()
      const view = response.headers.get("X-Session-View")
      if (
        response.status === 401 ||
        result.code === "SESSION_CHANGED" ||
        (view && view !== sessionView)
      ) {
        onMismatch()
        return
      }

      if (response.ok) {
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
      setMessage({
        ok: false,
        text: "Не удалось связаться с сервером. Попробуйте снова.",
      })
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
