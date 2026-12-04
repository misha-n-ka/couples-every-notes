import type { Metadata } from "next"

import { DesignReview } from "./design-review"

export const metadata: Metadata = {
  title: "Design Review — Couples Dashboard",
  description:
    "Каталог компонентов дизайн-системы для визуальной проверки. Без авторизации и запросов к бэкенду.",
  robots: { index: false, follow: false },
}

export default function DesignPage() {
  return <DesignReview />
}
