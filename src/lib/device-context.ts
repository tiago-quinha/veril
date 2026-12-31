import { Capacitor, registerPlugin } from "@capacitor/core"
import { NATIVE_BANK_SYNC } from "@/lib/native-app"

/**
 * Tells the Android app who is signed in and where to send its background requests.
 * The address carries the user's device token (see proxy.ts): without it the server
 * rejects the daily notifications and the captured bank transactions.
 */
export async function syncDeviceContext(userId: string): Promise<void> {
  if (!userId || !Capacitor.isNativePlatform()) return
  const res = await fetch("/api/user/sync-token")
  if (!res.ok) return
  const { token } = await res.json()
  const BankSync = registerPlugin<any>(NATIVE_BANK_SYNC)
  await BankSync.setSyncContext({ userId, baseUrl: `https://getveril.com/d/${token}` })
  await BankSync.syncActiveNotifications()
}
