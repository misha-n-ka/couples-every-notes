import { eq } from "drizzle-orm"
import type { Viewport } from "next"
import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { db, getVerifiedSession } from "@/lib/server/auth"
import { user } from "@/lib/server/schema"
import { DashboardHeader } from "../dashboard-header"
import { ReloadSession } from "../session-error"
import { AssistantChat } from "./chat"

export const viewport: Viewport = { interactiveWidget: "resizes-content" }

export default async function AssistantPage() {
  const viewer = await getVerifiedSession(await headers()).catch(
    () => undefined
  )
  if (viewer && !viewer.identity) redirect("/?account=expired")
  if (!viewer?.identity)
    return (
      <main className="mx-auto max-w-xl p-6">
        <ReloadSession />
      </main>
    )

  const { userId, sessionView } = viewer.identity
  const [profile] = await db
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
    .catch(() => [])
  return (
    <div className="phase-two-controls notes-shell flex h-dvh flex-col">
      <DashboardHeader section="assistant" displayName={profile?.name} />
      <main className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col pb-[calc(4.25rem+max(0.5rem,env(safe-area-inset-bottom)))] lg:pb-0">
        <h1 className="sr-only">Ассистент</h1>
        <AssistantChat key={sessionView} sessionView={sessionView} />
      </main>
    </div>
  )
}
