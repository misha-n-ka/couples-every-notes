import type { ComponentProps } from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "cn"

export function NativeSelect({
  className,
  ...props
}: ComponentProps<"select">) {
  return (
    <div className="relative">
      <select
        {...props}
        className={cn(
          "block min-h-11 w-full appearance-none rounded-(--radius-control) border border-border-default bg-surface-card ps-(--space-3) pe-10 text-base text-text-primary focus-visible:outline-2 focus-visible:outline-focus-ring disabled:opacity-50",
          className
        )}
      />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute end-[calc(var(--space-3)+1px)] top-1/2 size-4 -translate-y-1/2 text-text-secondary"
      />
    </div>
  )
}
