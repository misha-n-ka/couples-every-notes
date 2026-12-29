import type { ReactNode } from "react"
import Link from "next/link"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { PairNotice } from "./pair-notice"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { getVerifiedSession } from "@/lib/server/auth"

export async function AccountPage({
  title,
  render,
}: {
  title: string
  render: (sessionView: string) => ReactNode
}) {
  const viewer = await getVerifiedSession(await headers()).catch(
    () => undefined
  )
  if (viewer && !viewer.identity) redirect("/?account=expired")

  return (
    <main className="phase-two-controls mx-auto grid w-full max-w-xl gap-6 px-4 py-6 sm:py-14">
      <Button
        variant="ghost"
        className="min-h-11 justify-self-start"
        nativeButton={false}
        render={<Link href="/" prefetch={false} />}
      >
        <ArrowLeft aria-hidden="true" />
        На главную
      </Button>
      <Card className="min-w-0 text-base [--card-spacing:1.25rem] sm:[--card-spacing:2rem]">
        <CardHeader className="border-b pb-5">
          <h1 className="font-serif text-4xl tracking-tight sm:text-5xl">
            {title}
          </h1>
        </CardHeader>
        <CardContent>
          {viewer?.identity ? (
            <>
              <PairNotice
                key={viewer.identity.sessionView}
                sessionView={viewer.identity.sessionView}
              />
              {render(viewer.identity.sessionView)}
            </>
          ) : (
            <p role="alert">
              Сервер недоступен. Обновите страницу и попробуйте ещё раз
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
