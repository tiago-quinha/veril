const PROVIDERS = ["gemini", "openai", "groq", "ollama"]

/** True only when the person's own key, not the server's, pays for the call. */
/** A key as the provider will get it: a pair of quotes is not a key, and must not count as one. */
export const cleanApiKey = (key: string | null | undefined) =>
  (key ?? "").replace(/^\ufeff/, "").trim().replace(/^['"]+|['"]+$/g, "").trim()

export function ownKeyCovers(customKey: string, provider: string, providers: string[] = PROVIDERS): boolean {
  return cleanApiKey(customKey) !== "" && providers.includes((provider || "gemini").toLowerCase())
}

const used = new Map<string, { day: string; count: number }>()

/** A per-day ceiling for automatic AI calls, per server instance. */
export function allowDaily(key: string, max: number, now = new Date()): boolean {
  const day = now.toISOString().slice(0, 10)
  const entry = used.get(key)
  if (!entry || entry.day !== day) {
    used.set(key, { day, count: 1 })
    return true
  }
  entry.count += 1
  return entry.count <= max
}
