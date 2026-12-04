export const displayNameLimit = 80

export function normalizeDisplayName(value: unknown) {
  if (
    typeof value !== "string" ||
    !value.isWellFormed() ||
    value.includes("\0")
  )
    return null

  const name = value.trim()
  return name.length > 0 && name.length <= displayNameLimit ? name : null
}
