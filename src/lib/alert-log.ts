/** Which alerts a person already got, kept in profiles.notification_preferences under "last_sent". */

const COOLDOWN_MS = 18 * 3_600_000
const KEEP_MS = 48 * 3_600_000

const asObject = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {})

export function wasSentRecently(saved: unknown, key: string, now = Date.now()): boolean {
  const at = asObject(asObject(saved).last_sent)[key]
  return typeof at === "number" && now - at < COOLDOWN_MS
}

export function recordAlert(saved: unknown, key: string, now = Date.now()) {
  const recent = Object.entries(asObject(asObject(saved).last_sent)).filter(([, at]) => now - Number(at) < KEEP_MS)
  return { ...asObject(saved), last_sent: { ...Object.fromEntries(recent), [key]: now } }
}
