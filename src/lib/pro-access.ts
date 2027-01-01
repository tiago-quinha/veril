// Single source of truth for "does this account have PRO?".
// Safe to import from both server and client code.

/**
 * September 2026 promo: while true, every account gets PRO features for free.
 * Setting this to false ends the promo everywhere (server checks and UI).
 */
export const SEPTEMBER_2026_PROMO_ACTIVE: boolean = false

export interface ProProfile {
  subscription_tier?: string | null
  pro_expires_at?: string | null
}

/**
 * PRO the account holds itself, ignoring the promo.
 * A missing pro_expires_at means no expiry (accounts upgraded before recurring billing).
 */
export function hasActivePro(profile: ProProfile | null | undefined, now: Date = new Date()): boolean {
  if ((profile?.subscription_tier || "").toUpperCase() !== "PRO") return false
  if (!profile?.pro_expires_at) return true
  return new Date(profile.pro_expires_at).getTime() > now.getTime()
}

/** Whether PRO features are unlocked, including through the promo. */
export function hasProAccess(profile: ProProfile | null | undefined, now: Date = new Date()): boolean {
  return SEPTEMBER_2026_PROMO_ACTIVE || hasActivePro(profile, now)
}
