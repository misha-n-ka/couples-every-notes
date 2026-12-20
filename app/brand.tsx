import { Heart } from "lucide-react"

export function Brand() {
  return (
    <span className="inline-flex items-center gap-2 text-xl font-bold tracking-tight">
      <span aria-hidden="true" className="relative size-9">
        <Heart className="absolute top-0 right-0 size-7 rotate-12 fill-primary text-primary" />
        <Heart className="absolute bottom-0 left-0 size-6 -rotate-12 fill-primary stroke-background" />
      </span>
      Для двоих
    </span>
  )
}
