"use client"

import { useEffect, useRef } from "react"
import { triggerHapticImpact } from "@/lib/haptics"
import { ImpactStyle } from "@capacitor/haptics"
import { toast } from "sonner"

interface MotionPrivacyOptions {
  isPrivacyMode: boolean
  setPrivacyMode: (val: boolean | ((prev: boolean) => boolean)) => void
  enabled?: boolean
}

/**
 * Trading 212 Style Motion Privacy Shield:
 * Automatically toggles Privacy Mode (hiding/masking balances) when:
 * 1. The phone is shaken vigorously.
 * 2. The phone is flipped face-down (on table or in public).
 */
export function useMotionPrivacy({
  setPrivacyMode,
  enabled = true,
}: MotionPrivacyOptions) {
  const lastShakeTime = useRef<number>(0)
  const lastFaceDownTime = useRef<number>(0)
  const isFaceDownRef = useRef<boolean>(false)
  const lastAcc = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 0 })

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return

    // 1. Shake Detection via DeviceMotionEvent
    const handleMotion = (event: DeviceMotionEvent) => {
      const now = Date.now()
      if (now - lastShakeTime.current < 1000) return // Cooldown

      const acc = event.acceleration || event.accelerationIncludingGravity
      if (!acc || acc.x === null || acc.y === null || acc.z === null) return

      const deltaX = Math.abs(acc.x - lastAcc.current.x)
      const deltaY = Math.abs(acc.y - lastAcc.current.y)
      const deltaZ = Math.abs(acc.z - lastAcc.current.z)

      lastAcc.current = { x: acc.x, y: acc.y, z: acc.z }

      // Total delta acceleration
      const delta = deltaX + deltaY + deltaZ
      if (delta > 22) { // Crisp shake threshold
        lastShakeTime.current = now
        triggerHapticImpact(ImpactStyle.Medium)
        setPrivacyMode(prev => {
          const next = !prev
          toast(next ? "🔒 Privacy Shield Activated (Shake)" : "🔓 Privacy Shield Deactivated", {
            duration: 1500,
            position: "top-center"
          })
          return next
        })
      }

      // Check if phone is resting face-down via gravity vector (z ~ -9.8 m/s²)
      if (event.accelerationIncludingGravity && event.accelerationIncludingGravity.z !== null) {
        const gravityZ = event.accelerationIncludingGravity.z
        if (gravityZ < -8.0 && !isFaceDownRef.current) {
          isFaceDownRef.current = true
          lastFaceDownTime.current = now
          triggerHapticImpact(ImpactStyle.Light)
          setPrivacyMode(true)
        } else if (gravityZ > -4.0 && isFaceDownRef.current) {
          isFaceDownRef.current = false
        }
      }
    }

    // 2. Face-down Detection via DeviceOrientationEvent
    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.beta === null) return

      const beta = Math.abs(event.beta)
      const gamma = event.gamma !== null ? Math.abs(event.gamma) : 0
      const now = Date.now()

      // Phone is flat face-down if beta is around 180 (+/- 25 deg) and gamma is near 0 (+/- 35 deg)
      const isFlippedFaceDown = beta > 155 && beta < 205 && gamma < 40

      if (isFlippedFaceDown && !isFaceDownRef.current && now - lastFaceDownTime.current > 1500) {
        isFaceDownRef.current = true
        lastFaceDownTime.current = now
        triggerHapticImpact(ImpactStyle.Light)
        setPrivacyMode(true)
      } else if (!isFlippedFaceDown && isFaceDownRef.current) {
        isFaceDownRef.current = false
      }
    }

    try {
      window.addEventListener("devicemotion", handleMotion, { passive: true })
      window.addEventListener("deviceorientation", handleOrientation, { passive: true })
    } catch {}

    return () => {
      try {
        window.removeEventListener("devicemotion", handleMotion)
        window.removeEventListener("deviceorientation", handleOrientation)
      } catch {}
    }
  }, [enabled, setPrivacyMode])
}
