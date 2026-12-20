export function invitationToken(hash: string): string | null {
  // Older links use #token=… and some clients encode the separator.
  try {
    return (
      /^#(?:\/|token=)([a-f\d]{64})$/u.exec(decodeURIComponent(hash))?.[1] ??
      null
    )
  } catch {
    return null
  }
}

export function pastedInvitationToken(
  value: string,
  origin: string
): string | null {
  try {
    const url = new URL(value)
    if (url.origin !== origin || url.pathname !== "/pair/accept" || url.search)
      return null
    return invitationToken(url.hash)
  } catch {
    return null
  }
}
