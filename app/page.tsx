import { headers } from "next/headers"

import { NotesApplication } from "./private-notes"
import { getVerifiedSession } from "@/lib/server/auth"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ account?: string; error?: string }>
}) {
  const query = await searchParams
  const session = await getVerifiedSession(await headers()).catch(
    () => undefined
  )

  return (
    <NotesApplication
      initialSessionView={
        session ? (session.identity?.sessionView ?? null) : undefined
      }
      initialMessage={
        query.error !== undefined
          ? "Вход через Яндекс не завершён. Попробуйте ещё раз."
          : query.account === "expired"
            ? "Войдите снова, чтобы открыть свои заметки"
            : undefined
      }
    />
  )
}
