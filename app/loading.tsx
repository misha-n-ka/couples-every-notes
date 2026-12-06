import { Skeleton } from "@/components/ui/skeleton"

export default function Loading() {
  return (
    <div role="status" className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
      <span className="sr-only">Загружаем данные…</span>
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="flex flex-col gap-3 rounded-2xl border bg-card p-4"
        >
          <div className="flex items-center gap-3">
            <Skeleton className="size-8 shrink-0 rounded-xl" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ))}
    </div>
  )
}
