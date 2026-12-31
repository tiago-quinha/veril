// "Try without account": every visitor gets a throwaway account with sample data.
// The flag lives in app_metadata, which only the server (service role) can write.

export const DEMO_LIFETIME_MS = 24 * 60 * 60 * 1000
export const DEMO_BLOCKED_MESSAGE = "Not available in demo mode. Create a free account to use this."

export function isDemoUser(user: { app_metadata?: Record<string, unknown> } | null | undefined): boolean {
  return user?.app_metadata?.demo === true
}
