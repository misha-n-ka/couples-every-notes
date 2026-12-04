"use client"

import { useState } from "react"
import { CalendarIcon } from "lucide-react"
import type { DateRange } from "react-day-picker"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

function CalendarSection() {
  return (
    <div className="flex flex-wrap items-start gap-6">
      <div>
        <p className="mb-2 text-sm font-medium">Одиночный выбор</p>
        <CalendarDemo mode="single" />
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">Диапазон</p>
        <CalendarDemo mode="range" />
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">С выпадающими списками</p>
        <CalendarDemo mode="single" captionLayout="dropdown" />
      </div>
    </div>
  )
}

function CalendarDemo({
  mode,
  captionLayout = "label",
}: {
  mode: "single" | "range"
  captionLayout?: "label" | "dropdown"
}) {
  const [single, setSingle] = useState<Date | undefined>(new Date())
  const [range, setRange] = useState<DateRange | undefined>()

  if (mode === "range") {
    return (
      <Calendar
        mode="range"
        selected={range}
        onSelect={setRange}
        captionLayout={captionLayout}
      />
    )
  }

  return (
    <Calendar mode="single" selected={single} onSelect={setSingle} captionLayout={captionLayout} />
  )
}

// Паттерн из дизайн-системы: поле расписания — встроенный календарь в Popover и время ЧЧ:ММ.
function ScheduleFieldSection() {
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState<Date | undefined>(new Date())

  return (
    <div className="flex flex-wrap items-end gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="review-schedule-date">Дата</Label>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                variant="outline"
                className="w-48 justify-start font-normal"
                aria-expanded={open}
              />
            }
          >
            <CalendarIcon data-icon="inline-start" />
            {date ? date.toLocaleDateString("ru-RU") : "Выберите дату"}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto p-0">
            <Calendar
              mode="single"
              selected={date}
              onSelect={(nextDate) => {
                setDate(nextDate)
                setOpen(false)
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="review-schedule-time">Время</Label>
        <Input id="review-schedule-time" type="time" defaultValue="19:00" className="w-32" />
      </div>
    </div>
  )
}

export function DesignReviewCalendar() {
  return (
    <>
      <section className="flex flex-col gap-4 rounded-[var(--radius-card)] bg-surface-card p-5 text-sm text-text-primary shadow-[var(--elevation-card)] ring-1 ring-foreground/5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-medium">Calendar</h2>
          <p className="text-muted-foreground">
            Календарь: одиночный выбор, диапазон и выпадающие списки месяца и года.
          </p>
        </div>
        <CalendarSection />
      </section>
      <section className="flex flex-col gap-4 rounded-[var(--radius-card)] bg-surface-card p-5 text-sm text-text-primary shadow-[var(--elevation-card)] ring-1 ring-foreground/5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-medium">Календарь в Popover</h2>
          <p className="text-muted-foreground">
            Паттерн расписания из дизайн-системы: календарь в Popover и поле времени ЧЧ:ММ.
          </p>
        </div>
        <ScheduleFieldSection />
      </section>
    </>
  )
}
