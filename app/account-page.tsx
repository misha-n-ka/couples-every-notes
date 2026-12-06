import type { ReactNode } from "react"
import Link from "next/link"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { ArrowLeft } from "lucide-react"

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
    <main className="phase-two-controls mx-auto grid w-full max-w-lg gap-4 px-4 py-8">
      <Button
        variant="ghost"
        className="min-h-11 justify-self-start"
        nativeButton={false}
        render={<Link href="/" prefetch={false} />}
      >
        <ArrowLeft aria-hidden="true" />
        На главную
      </Button>
      <Card className="min-w-0 text-base [--card-spacing:1.5rem]">
        <CardHeader>
          <h1 className="text-[1.75rem]/9 font-semibold">{title}</h1>
        </CardHeader>
        <CardContent>
          {viewer?.identity ? (
            render(viewer.identity.sessionView)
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
