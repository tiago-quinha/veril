"use client"

import { useEffect } from "react"
import { Analytics } from "@vercel/analytics/next"
import { track } from "@vercel/analytics"

const UTM_STORAGE_KEY = "veril_first_touch_utm"

export interface UtmPayload {
  utm_source?: string
  utm_medium?: string
  utm_campaign?: string
  utm_content?: string
  utm_term?: string
}

export function getStoredUtm(): UtmPayload {
  if (typeof window === "undefined") return {}
  try {
    const raw = sessionStorage.getItem(UTM_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

export function trackJourneyEvent(
  eventName: string,
  extra?: Record<string, string | number | boolean>
) {
  try {
    const utm = getStoredUtm()
    const payload: Record<string, string | number | boolean> = {
      ...(utm.utm_source ? { utm_source: utm.utm_source } : {}),
      ...(utm.utm_medium ? { utm_medium: utm.utm_medium } : {}),
      ...(utm.utm_campaign ? { utm_campaign: utm.utm_campaign } : {}),
      ...(utm.utm_content ? { utm_content: utm.utm_content } : {}),
      ...(extra || {}),
    }
    track(eventName, payload)
  } catch {
    // Analytics must never interrupt UX
  }
}

export function VercelAnalyticsTracker() {
  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const params = new URLSearchParams(window.location.search)
      const utmKeys: (keyof UtmPayload)[] = [
        "utm_source",
        "utm_medium",
        "utm_campaign",
        "utm_content",
        "utm_term",
      ]
      const captured: UtmPayload = {}
      let hasAny = false

      for (const key of utmKeys) {
        const val = params.get(key)
        if (val) {
          captured[key] = val.slice(0, 80)
          hasAny = true
        }
      }

      if (hasAny) {
        sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(captured))
        trackJourneyEvent("utm_landing", {
          landing_path: window.location.pathname,
        })
      }
    } catch {
      // Non-fatal
    }
  }, [])

  return <Analytics />
}
