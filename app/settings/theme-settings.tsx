"use client"

import { useSyncExternalStore } from "react"
import { useTheme } from "next-themes"

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

const themes = [
  { value: "system", label: "Как в системе" },
  { value: "light", label: "Светлая" },
  { value: "dark", label: "Тёмная" },
] as const

export function ThemeSettings() {
  const { theme, setTheme } = useTheme()
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )

  return (
    <fieldset className="grid gap-3">
      <legend className="mb-3 font-medium">Тема оформления</legend>
      <RadioGroup
        disabled={!ready}
        value={ready ? theme : null}
        onValueChange={(value: string) => setTheme(value)}
        aria-label="Тема оформления"
      >
        {themes.map(({ value, label }) => (
          <label
            key={value}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 hover:bg-muted"
          >
            <RadioGroupItem value={value} aria-label={label} />
            {label}
          </label>
        ))}
      </RadioGroup>
    </fieldset>
  )
}
