"use client"

import { CalendarDays, Home, MessageCircle, NotebookPen } from "lucide-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import type { NoteView } from "@/lib/private-note"
import { AccountMenu } from "./account-menu"
import { Brand } from "./brand"

const sections = [
  { id: "home", label: "Главная", Icon: Home, href: "/" },
  { id: "mine", label: "Заметки", Icon: NotebookPen, href: "/?section=mine" },
  {
    id: "events",
    label: "События",
    Icon: CalendarDays,
    href: "/?section=events",
  },
  {
    id: "assistant",
    label: "Ассистент",
    Icon: MessageCircle,
    href: "/assistant",
  },
] as const

export function DashboardHeader({
  section,
  displayName,
  onSectionChange,
}: {
  section: NoteView | "assistant"
  displayName?: string
  onSectionChange?: (section: NoteView) => void
}) {
  const activeSection =
    section === "shared" || section === "secret" ? "mine" : section
  return (
    <header className="shrink-0 border-b bg-card">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <Brand />
        <nav
          aria-label="Основная навигация"
          className="notes-navigation fixed inset-x-0 bottom-0 z-30 flex justify-around gap-1 border-t bg-card/95 p-2 backdrop-blur lg:static lg:gap-2 lg:rounded-lg lg:border-0 lg:bg-muted lg:p-1"
        >
          {sections.map(({ id, Icon, label, href }) => {
            const active = activeSection === id
            const select =
              id !== "assistant" && onSectionChange
                ? () => onSectionChange(id)
                : undefined
            return (
              <Button
                key={id}
                variant={active ? "secondary" : "ghost"}
                data-active={active}
                aria-current={active ? "page" : undefined}
                className="h-auto min-w-0 flex-1 flex-col gap-1 px-0 py-2 lg:flex-none lg:flex-row lg:gap-2 lg:px-5 lg:data-[active=true]:bg-card lg:data-[active=true]:text-primary lg:data-[active=true]:shadow-sm"
                onClick={select}
                nativeButton={!!select}
                render={
                  select ? undefined : <Link href={href} prefetch={false} />
                }
              >
                <Icon aria-hidden="true" />
                {label}
              </Button>
            )
          })}
        </nav>
        <div className="flex min-w-0 items-center justify-end gap-3">
          {displayName && (
            <span
              className="min-w-0 truncate text-sm font-medium"
              dir="auto"
              title={displayName}
            >
              {displayName}
            </span>
          )}
          <AccountMenu />
        </div>
      </div>
    </header>
  )
}
