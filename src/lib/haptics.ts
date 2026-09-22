import { Capacitor } from "@capacitor/core"
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics"

/**
 * Unified Haptic Feedback Engine for LEGER_OS
 * Uses native @capacitor/haptics on Android/iOS Capacitor APK,
 * with graceful fallback to navigator.vibrate on Android Chrome / PWA.
 */
export async function triggerHapticImpact(style: ImpactStyle = ImpactStyle.Light): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.impact({ style })
    } else if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      const duration = style === ImpactStyle.Heavy ? 35 : style === ImpactStyle.Medium ? 20 : 10
      navigator.vibrate(duration)
    }
  } catch {
    // Suppress unhandled haptic errors in restricted browser contexts
  }
}

export async function triggerHapticNotification(type: NotificationType = NotificationType.Success): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.notification({ type })
    } else if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      if (type === NotificationType.Success) {
        navigator.vibrate([10, 30, 15])
      } else if (type === NotificationType.Warning) {
        navigator.vibrate([20, 40, 20])
      } else {
        navigator.vibrate([40, 60, 40])
      }
    }
  } catch {
    // Suppress unhandled haptic errors
  }
}

export async function triggerHapticSelection(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.selectionChanged()
    } else if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(8)
    }
  } catch {
    // Suppress unhandled haptic errors
  }
}
