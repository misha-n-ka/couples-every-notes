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

export type Dialog = {
  question: string
  result: AssistantResponse
  contextReset?: boolean
}[]

export function sameAssistantAccess(previous: string, current: string) {
  return previous.split(".")[0] === current.split(".")[0]
}

export function reconcileDialog(
  dialog: Dialog,
  previous: string | null,
  current: string | null
): Dialog {
  if (previous === current) return dialog
  if (!previous || !current || !sameAssistantAccess(previous, current))
    return []
  return dialog.map((item, index) => ({
    ...item,
    result: { ...item.result, continuation: undefined },
    contextReset: item.contextReset || index === dialog.length - 1,
  }))
}

// Удаляем остатки прежней локальной истории без переноса недоверенных сообщений в БД.
export function clearLegacyAssistantDialog() {
  try {
    sessionStorage.removeItem("assistant-dialog")
  } catch {
    // Хранилище вкладки может быть отключено.
    return
  }
}
