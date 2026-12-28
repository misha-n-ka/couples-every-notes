export const aiCategories = [
  "privateNotes",
  "privateEvents",
  "sharedNotes",
  "sharedEvents",
] as const

export type AiCategory = (typeof aiCategories)[number]
export type AiSettings = Record<AiCategory, boolean>
