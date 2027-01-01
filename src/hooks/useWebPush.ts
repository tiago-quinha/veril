"use client"

import { allowNativeAlerts } from "@/lib/ask-to-notify"
import { t as tr } from "@/lib/i18n"
import { useState, useEffect, useCallback } from "react"
import { toast } from "sonner"
import { Capacitor } from "@capacitor/core"
import { LocalNotifications } from "@capacitor/local-notifications"

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

/** A subscription made with an older server key is rejected by the push service: replace it. */
async function renewIfKeyChanged(
  reg: ServiceWorkerRegistration,
  sub: PushSubscription | null
): Promise<PushSubscription | null> {
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const usedKey = sub?.options?.applicationServerKey
  if (!sub || !vapidPublicKey || !usedKey) return sub

  const key = urlBase64ToUint8Array(vapidPublicKey)
  const used = new Uint8Array(usedKey)
  if (used.length === key.length && used.every((byte, i) => byte === key[i])) return sub

  await sub.unsubscribe()
  const newSub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subscription: newSub.toJSON(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
    })
  })
  return newSub
}

export function useWebPush() {
  const [isSupported, setIsSupported] = useState(() => {
    if (typeof window !== "undefined") {
      return (
        Boolean((window as any).Capacitor) ||
        ("serviceWorker" in navigator && "PushManager" in window)
      )
    }
    return false
  })
  const [permission, setPermission] = useState<NotificationPermission>("default")
  const [subscription, setSubscription] = useState<PushSubscription | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  // 1. Check support and register Service Worker and Native Push
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      setIsSupported(true)
      LocalNotifications.checkPermissions().then(({ display }) => {
        setPermission(display === "granted" || display === "denied" ? display : "default")
      }).catch(() => {})

      // Wire tap listener to route to Transaction Resolver drawer
      LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
        const extra = action.notification.extra
        const txId = extra?.txId || "demo"
        if (typeof window !== "undefined") {
          window.location.href = `/resolve/${txId}`
        }
      }).catch(() => {})
      return
    }

    if (typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window) {
      setIsSupported(true)
      if (typeof Notification !== "undefined") {
        setPermission(Notification.permission)
      }

      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          return reg.pushManager.getSubscription().then((sub) => renewIfKeyChanged(reg, sub))
        })
        .then((sub) => {
          setSubscription(sub)
        })
        .catch((err) => {
          console.error("[WebPush] SW Registration failed:", err)
        })
    }
  }, [])

  // 2. Subscribe to Web Push / Native Push
  const subscribe = useCallback(async () => {
    setIsLoading(true)
    try {
      // Never register with Firebase here: the app has no project there, and trying to closes it
      if (Capacitor.isNativePlatform()) {
        const allowed = await allowNativeAlerts()
        setPermission(allowed ? "granted" : "denied")
        if (allowed) toast.success(tr("Alerts are on."))
        else toast.error(tr("Android is blocking them. Open the phone settings, Apps, Veril, Notifications, and allow them."))
        setIsLoading(false)
        return allowed
      }

      // Check browser/webview Service Worker Push Support
      if (typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window) {
        const reg = await navigator.serviceWorker.ready
        const perm = await Notification.requestPermission()
        setPermission(perm)

        if (perm === "granted") {
          const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
          if (!vapidPublicKey) throw new Error("Push notifications are not configured.")
          const convertedKey = urlBase64ToUint8Array(vapidPublicKey)

          const newSub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: convertedKey
          })

          const userTimezone = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC"
          const res = await fetch("/api/push/subscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ 
              subscription: newSub.toJSON(),
              timezone: userTimezone
            })
          })

          if (!res.ok) {
            throw new Error("Failed to persist push subscription to server")
          }

          setSubscription(newSub)
          toast.success(tr("Alerts are on."))
          setIsLoading(false)
          return true
        }
      }

      toast.error(tr("This browser cannot show alerts."))
      setIsLoading(false)
      return false
    } catch (err: any) {
      console.error("[WebPush] Subscribe error:", err)
      toast.error(tr("Could not turn the alerts on."))
      setIsLoading(false)
      return false
    }
  }, [isSupported])

  // 3. Unsubscribe
  const unsubscribe = useCallback(async () => {
    if (Capacitor.isNativePlatform()) {
      setPermission("default")
      toast.info(tr("Alerts are off."))
      return true
    }

    if (!subscription) return false

    setIsLoading(true)
    try {
      const endpoint = subscription.endpoint
      await subscription.unsubscribe()

      // Inform server
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint })
      })

      setSubscription(null)
      toast.success(tr("Alerts are off."))
      setIsLoading(false)
      return true
    } catch (err: any) {
      console.error("[WebPush] Unsubscribe error:", err)
      toast.error(tr("Could not turn the alerts off."))
      setIsLoading(false)
      return false
    }
  }, [subscription])

  // 4. Send Test Push Alert
  const sendTestNotification = useCallback(async () => {
    try {
      if (Capacitor.isNativePlatform()) {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(Math.random() * 10000),
              title: "Santander: -€14.50",
              body: "Tap to identify store & categorize.",
              extra: { txId: "demo" },
              schedule: { at: new Date(Date.now() + 500) }
            }
          ]
        })
        toast.success("Test notification dispatched to your device.")
        return
      }

      const res = await fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Santander: -€14.50",
          body: "Tap to identify store & categorize.",
          amount: -14.50,
          url: "/resolve/demo"
        })
      })
      const data = await res.json()
      if (data.success) {
        toast.success("Test notification dispatched to your device.")
      } else {
        toast.error(data.reason || data.error || "Could not dispatch test notification.")
      }
    } catch (e) {
      toast.error("Failed to trigger test notification.")
    }
  }, [])

  const isSubscribed = Boolean(subscription) || (Capacitor.isNativePlatform() && permission === "granted")

  return {
    isSupported,
    permission,
    isSubscribed,
    isLoading,
    subscribe,
    unsubscribe,
    sendTestNotification
  }
}
