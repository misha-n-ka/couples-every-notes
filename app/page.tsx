import { headers } from "next/headers"

import { AccountPanel } from "./account-panel"
import { NotesApplication } from "./private-notes"
import { getVerifiedSession } from "@/lib/server/auth"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ account?: string; error?: string }>
}) {
  const query = await searchParams
  if (query.account === "reset") {
    return (
      <AccountPanel
        initialStep={
          query.error === undefined ? "reset-password" : "reset-invalid"
        }
      />
    )
  }
  const session = await getVerifiedSession(await headers()).catch(
    () => undefined
  )

  return (
    <NotesApplication
      initialSessionView={
        session ? (session.identity?.sessionView ?? null) : undefined
      }
      initialStep={
        query.account === "verified"
          ? query.error === undefined
            ? "verified"
            : "resend"
          : "sign-in"
      }
      initialMessage={
        query.account === "expired"
          ? "Войдите снова, чтобы открыть свои заметки"
          : undefined
      }
    />
  )
}
