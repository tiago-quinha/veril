"use client"

import { useEffect } from "react"
import { triggerHapticImpact } from "@/lib/haptics"
import { ImpactStyle } from "@capacitor/haptics"
import { createFaceDownDetector } from "@/lib/face-down"

interface MotionPrivacyOptions {
  isPrivacyMode: boolean
  setPrivacyMode: (val: boolean | ((prev: boolean) => boolean)) => void
  enabled?: boolean
}

/**
 * Trading 212 style: turning the screen towards the floor hides the balances,
 * doing it again shows them.
 */
export function useMotionPrivacy({
  setPrivacyMode,
  enabled = true,
}: MotionPrivacyOptions) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return

    const detect = createFaceDownDetector()
    const handleMotion = (event: DeviceMotionEvent) => {
      const z = event.accelerationIncludingGravity?.z
      if (z === null || z === undefined || !detect(z, Date.now())) return
      triggerHapticImpact(ImpactStyle.Light)
      setPrivacyMode(prev => !prev)
    }

    window.addEventListener("devicemotion", handleMotion, { passive: true })
    return () => window.removeEventListener("devicemotion", handleMotion)
  }, [enabled, setPrivacyMode])
}
