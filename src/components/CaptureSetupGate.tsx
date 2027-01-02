"use client"

import React, { useEffect, useState } from "react"
import { Capacitor, registerPlugin } from "@capacitor/core"
import { OnboardingView } from "@/components/OnboardingView"
import { needsCaptureSetup } from "@/lib/capture-setup"
import { isDemoUser } from "@/lib/demo"
import { NATIVE_BANK_SYNC } from "@/lib/native-app"
import { hasActivePro } from "@/lib/pro-access"
import { useSystem } from "@/lib/SystemContext"

/** Accounts made on the website never saw the step that turns on capture: the app shows it once, the first time it opens. */
export function CaptureSetupGate() {
  const { user, profile } = useSystem()
  const [isOpen, setIsOpen] = useState(false)
  const askedKey = `veril_capture_asked_${profile?.id}`

  useEffect(() => {
    if (!profile?.id || Capacitor.getPlatform() !== "android") return
    registerPlugin<any>(NATIVE_BANK_SYNC)
      .isNotificationAccessGranted()
      .then((res: any) => setIsOpen(needsCaptureSetup({
        androidApp: true,
        onboarded: profile.onboarding_completed === true,
        isPro: hasActivePro(profile),
        isDemo: isDemoUser(user),
        granted: Boolean(res?.granted),
        alreadyAsked: localStorage.getItem(askedKey) === "1",
      })))
      .catch(() => {})
    // Only when the account is known: granting access must not close the step under the person
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, profile?.onboarding_completed])

  if (!isOpen) return null
  return (
    <div className="fixed inset-0 z-[100010] bg-background">
      <OnboardingView
        captureOnly
        onDone={() => {
          localStorage.setItem(askedKey, "1")
          setIsOpen(false)
        }}
      />
    </div>
  )
}
