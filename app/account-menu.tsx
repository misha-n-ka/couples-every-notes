"use client"

import { MessageCircle, Settings, UserRound } from "lucide-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function AccountMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Профиль"
        render={<Button variant="outline" size="icon" className="size-11" />}
      >
        <UserRound aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="rounded-lg">
        <DropdownMenuItem
          className="min-h-11 rounded-md"
          render={<Link href="/profile" prefetch={false} />}
        >
          <UserRound aria-hidden="true" />
          Профиль
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11 rounded-md"
          render={<Link href="/assistant" prefetch={false} />}
        >
          <MessageCircle aria-hidden="true" />
          Ассистент
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11 rounded-md"
          render={<Link href="/settings" prefetch={false} />}
        >
          <Settings aria-hidden="true" />
          Настройки
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
