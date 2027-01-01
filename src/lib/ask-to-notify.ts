import { Capacitor } from "@capacitor/core"
import { LocalNotifications } from "@capacitor/local-notifications"

/** Android 13 and later show nothing until the person allows it, so ask once capture is on. */
export async function askToNotify() {
  if (!Capacitor.isNativePlatform()) return
  try {
    const { display } = await LocalNotifications.checkPermissions()
    if (display.startsWith("prompt")) await LocalNotifications.requestPermissions()
  } catch (err) {
    console.warn("Could not ask for the notification permission:", err)
  }
}

/** The phone makes the alerts itself, so its own permission is all they need. */
export async function allowNativeAlerts(): Promise<boolean> {
  const { display } = await LocalNotifications.requestPermissions()
  return display === "granted"
}
