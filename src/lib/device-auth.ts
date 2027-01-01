import crypto from "crypto"

function getSigningSecret(): string {
  return (
    process.env.DEVICE_SYNC_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.CRON_SECRET ||
    ""
  )
}

/**
 * Per-user webhook token (32 hex chars) for the Android app and iOS Shortcuts.
 * Moving the epoch on retires every token given out before. Accounts that never moved it keep their first token.
 */
export function deriveDeviceWebhookToken(userId: string, epoch: number = 0): string {
  const secret = getSigningSecret()
  if (!secret || !userId) return ""
  return crypto
    .createHmac("sha256", secret)
    .update(epoch ? `veril-device-sync-v2:${userId}:${epoch}` : `veril-device-sync-v1:${userId}`)
    .digest("hex")
    .slice(0, 32)
}

/**
 * Constant-time verification of a per-user device webhook token.
 */
export function verifyDeviceWebhookToken(userId: string, providedToken: string | null | undefined, epoch: number = 0): boolean {
  if (!userId || !providedToken) return false
  const expected = deriveDeviceWebhookToken(userId, epoch)
  if (!expected) return false
  const clean = providedToken.replace(/^Bearer\s+/i, "").trim()
  if (clean.length !== expected.length) return false
  try {
    return crypto.timingSafeEqual(Buffer.from(clean, "utf8"), Buffer.from(expected, "utf8"))
  } catch {
    return false
  }
}

// Kept beside the sent alerts in profiles.notification_preferences
const readPreferences = async (admin: any, userId: string): Promise<Record<string, any> | null> => {
  const { data, error } = await admin.from("profiles").select("notification_preferences").eq("id", userId).maybeSingle()
  if (error || !data) return null
  const saved = data.notification_preferences
  return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {}
}

export async function isDeviceTokenValid(admin: any, userId: string, providedToken: string | null | undefined): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(userId || "") || !providedToken) return false
  const preferences = await readPreferences(admin, userId)
  return preferences !== null && verifyDeviceWebhookToken(userId, providedToken, Number(preferences.device_epoch) || 0)
}

export async function currentDeviceToken(admin: any, userId: string): Promise<string> {
  return deriveDeviceWebhookToken(userId, Number((await readPreferences(admin, userId))?.device_epoch) || 0)
}

/** Disconnects every phone and shortcut, and gives the token for the one asking. */
export async function resetDeviceTokens(admin: any, userId: string, now = Date.now()): Promise<string> {
  const { error } = await admin
    .from("profiles")
    .update({ notification_preferences: { ...(await readPreferences(admin, userId)), device_epoch: now } })
    .eq("id", userId)
  if (error) throw new Error(error.message)
  return deriveDeviceWebhookToken(userId, now)
}
