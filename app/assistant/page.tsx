import { eq } from "drizzle-orm"
import type { Viewport } from "next"
import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { db, getVerifiedSession } from "@/lib/server/auth"
import { user } from "@/lib/server/schema"
import { ReloadSession } from "../session-error"
import { AssistantScreen } from "./chat"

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
    <AssistantScreen
      key={sessionView}
      sessionView={sessionView}
      displayName={profile?.name}
    />
  )
}
