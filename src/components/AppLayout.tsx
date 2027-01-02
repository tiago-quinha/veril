"use client"

import { syncDeviceContext } from "@/lib/device-context"
import React, { Suspense } from "react"
import dynamic from "next/dynamic"
import { usePathname, useSearchParams } from "next/navigation"
import { CaptureSetupGate } from "@/components/CaptureSetupGate"
import { Navigation } from "@/components/Navigation"
import { Toaster } from "@/components/ui/sonner"
import { useSystem } from "@/lib/SystemContext"
import { useWebPush } from "@/hooks/useWebPush"
import { cn } from "@/lib/utils"
import { isDemoUser } from "@/lib/demo"
import { supabase } from "@/lib/supabase"
import { t as tr } from "@/lib/i18n"

const VerilAIAssistant = dynamic(
  () => import("@/components/VerilAIAssistant").then((m) => m.VerilAIAssistant),
  { ssr: false }
)

function DemoBanner() {
  const createAccount = async () => {
    await supabase.auth.signOut({ scope: "local" })
    window.location.href = "/login?signup=1"
  }

  return (
    <div className="sticky top-0 z-40 flex items-center justify-center gap-3 border-b border-border bg-card/95 backdrop-blur-md px-3 py-1.5 text-[10px] font-mono uppercase tracking-wider">
      <span className="text-muted-foreground">{tr("Demo mode · sample data")}</span>
      <button type="button" onClick={createAccount} className="font-bold text-foreground underline cursor-pointer">{tr("Create account")}</button>
    </div>
  )
}

function LayoutInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { user, profile, isSidebarCollapsed } = useSystem()

  // Initialize global push notification listeners
  useWebPush()

  // Android app: keep the background notification requests signed in
  const userId = profile?.id
  React.useEffect(() => {
    if (userId) syncDeviceContext(userId).catch(() => {})
  }, [userId])

  const isStandalonePage = 
    pathname === '/about' ||
    pathname === '/login' || 
    pathname === '/signup' || 
    pathname?.startsWith('/shortcuts') || 
    pathname?.startsWith('/resolve') || 
    pathname === '/terms' || 
    pathname === '/privacy' ||
    searchParams.get('resolveTxId') !== null
  const isOnboarding = searchParams.get('onboarding') === 'true' || 
                       searchParams.get('force_onboarding') === 'true' || 
                       (pathname === '/' && profile && profile.onboarding_completed === false)

  if (isStandalonePage || isOnboarding) {
    return (
      <main id="main-content" className="w-full min-h-screen h-auto overflow-y-auto bg-background">
        {children}
        <Toaster />
      </main>
    )
  }

  return (
    <div className="flex flex-col md:flex-row flex-1 h-dvh md:h-screen overflow-hidden min-w-0 max-w-full relative">
      <Suspense fallback={<div className="hidden md:flex md:w-64 bg-background border-r border-border shrink-0" />}>
        <Navigation />
      </Suspense>
      <main 
        id="main-content" 
        className={cn(
          "flex-1 min-w-0 max-w-full h-[calc(100dvh-56px)] md:h-full overflow-y-auto overflow-x-hidden transition-[padding] duration-300",
          isSidebarCollapsed ? "md:pl-16" : "md:pl-64"
        )}
      >
        {isDemoUser(user) && <DemoBanner />}
        {children}
      </main>
      <Toaster />
      <VerilAIAssistant />
      <CaptureSetupGate />
    </div>
  )
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <LayoutInner>{children}</LayoutInner>
    </Suspense>
  )
}
