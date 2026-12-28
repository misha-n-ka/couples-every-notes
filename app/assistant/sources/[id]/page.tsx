import { headers } from "next/headers"

import { AccountPage } from "../../../account-page"
import { NoteCardSchedule } from "../../../note-events"
import { getVerifiedSession } from "@/lib/server/auth"
import { listAssistantNotes } from "@/lib/server/notes"

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

export default async function AssistantSourcePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const viewer = await getVerifiedSession(await headers()).catch(
    () => undefined
  )
  const note =
    viewer?.identity && uuid.test(id)
      ? await listAssistantNotes(viewer.identity.userId)
          .then((notes) =>
            notes.find((item) => item.id.toLowerCase() === id.toLowerCase())
          )
          .catch(() => undefined)
      : undefined

  return (
    <AccountPage
      title="Источник"
      render={(sessionView) =>
        note && sessionView === viewer?.identity?.sessionView ? (
          <article className="grid min-w-0 gap-4">
            <h2 className="text-xl font-semibold wrap-anywhere">
              {note.title}
            </h2>
            {note.schedule && <NoteCardSchedule schedule={note.schedule} />}
            {note.description && (
              <p className="wrap-anywhere whitespace-pre-wrap">
                {note.description}
              </p>
            )}
          </article>
        ) : (
          <p role="status">Запись недоступна</p>
        )
      }
    />
  )
}
