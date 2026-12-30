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
 * Derives a deterministic, per-user cryptographic webhook token (32 hex chars)
 * without requiring a schema migration. Used by native Android / iOS Shortcuts sync.
 */
export function deriveDeviceWebhookToken(userId: string): string {
  const secret = getSigningSecret()
  if (!secret || !userId) return ""
  return crypto
    .createHmac("sha256", secret)
    .update(`veril-device-sync-v1:${userId}`)
    .digest("hex")
    .slice(0, 32)
}

/**
 * Constant-time verification of a per-user device webhook token.
 */
export function verifyDeviceWebhookToken(userId: string, providedToken: string | null | undefined): boolean {
  if (!userId || !providedToken) return false
  const expected = deriveDeviceWebhookToken(userId)
  if (!expected) return false
  const clean = providedToken.replace(/^Bearer\s+/i, "").trim()
  if (clean.length !== expected.length) return false
  try {
    return crypto.timingSafeEqual(Buffer.from(clean, "utf8"), Buffer.from(expected, "utf8"))
  } catch {
    return false
  }
}
