export const monthKey = (now = new Date()) => now.toISOString().slice(0, 7)

/** AI requests used in the current calendar month (UTC). */
export function usageThisMonth(
  profile: { ai_quota_usage?: number | null; ai_quota_month?: string | null } | null | undefined,
  now = new Date()
): number {
  return profile?.ai_quota_month === monthKey(now) ? profile.ai_quota_usage ?? 0 : 0
}
