import type { Metadata } from "next"

import { DesignReviewNew } from "../design-review-new"

export const metadata: Metadata = {
  title: "Design Review: новые компоненты — Couples Dashboard",
  description:
    "Проверка новых компонентов дизайн-системы: Combobox, InputGroup, Progress. Без авторизации и запросов к бэкенду.",
  robots: { index: false, follow: false },
}

export default function DesignNewComponentsPage() {
  return <DesignReviewNew />
}
