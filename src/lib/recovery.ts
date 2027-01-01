export type RecoveryLink =
  | { kind: "confirmed" }
  | { kind: "reset"; tokens?: { access_token: string; refresh_token: string }; error?: string }

/** What the link that opened /auth/confirm is asking for. */
export function readRecoveryLink(search: string, hash: string): RecoveryLink {
  const query = new URLSearchParams(search)
  const fragment = new URLSearchParams(hash.replace(/^#/, ""))
  if (query.get("type") !== "recovery" && fragment.get("type") !== "recovery") return { kind: "confirmed" }

  const access_token = fragment.get("access_token")
  const refresh_token = fragment.get("refresh_token")
  if (access_token && refresh_token) return { kind: "reset", tokens: { access_token, refresh_token } }

  return { kind: "reset", error: fragment.get("error_description") || "This reset link is incomplete. Ask for a new one." }
}
