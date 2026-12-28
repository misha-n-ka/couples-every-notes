export const questionLimit = 1000

export type AssistantRequest = { question: string }

export type AssistantResponse = {
  answer: string
  sources: { id: string; title: string }[]
  partial: boolean
  empty: boolean
}
