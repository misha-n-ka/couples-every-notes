export const questionLimit = 1000

export type AssistantTurn = { question: string; answer: string }
export type AssistantContinuation = {
  turns: AssistantTurn[]
  signature: string
}

export type AssistantRequest = {
  question: string
  timeZone?: string
  continuation?: AssistantContinuation
}

export type AssistantResponse = {
  answer: string
  sources: { id: string; title: string }[]
  partial: boolean
  empty: boolean
  timeZone: string
  continuation?: AssistantContinuation
  historyTruncated: boolean
}
