"use client"

import { Settings, UserRound } from "lucide-react"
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
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          className="min-h-11"
          render={<Link href="/profile" prefetch={false} />}
        >
          <UserRound aria-hidden="true" />
          Профиль
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11"
          render={<Link href="/settings" prefetch={false} />}
        >
          <Settings aria-hidden="true" />
          Настройки
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
