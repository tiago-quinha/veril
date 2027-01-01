"use client"

import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from "react"
import { NATIVE_APP_ID, NATIVE_BANK_SYNC } from "@/lib/native-app"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { User, Session } from "@supabase/supabase-js"
import { hasActivePro, hasProAccess } from "@/lib/pro-access"
import { formatCurrency as formatCurr, formatDate as formatDt, getCurrencySymbol, getProPrice } from "@/lib/format"
import { toast } from "sonner"
import { Capacitor, registerPlugin } from "@capacitor/core"
import { App } from "@capacitor/app"
import { useMotionPrivacy } from "@/lib/use-motion-privacy"
import { syncPortfolioWidgetGlobal } from "@/lib/widget-sync"

const StripePaymentModal = dynamic(
  () => import("@/components/StripePaymentModal").then(m => ({ default: m.StripePaymentModal })),
  { ssr: false }
)
const StripeManageDrawer = dynamic(
  () => import("@/components/StripeManageDrawer").then(m => ({ default: m.StripeManageDrawer })),
  { ssr: false }
)
const FeedbackDrawer = dynamic(
  () => import("@/components/FeedbackDrawer").then(m => ({ default: m.FeedbackDrawer })),
  { ssr: false }
)

const BankSyncPlugin = typeof window !== "undefined" && Capacitor.isNativePlatform()
  ? registerPlugin<any>(NATIVE_BANK_SYNC)
  : null

interface SystemContextType {
  // Auth State
  user: User | null
  session: Session | null
  profile: any | null
  isLoading: boolean
  
  // Localization State & Helpers
  currency: string
  language: string
  currencySymbol: string
  formatCurrency: (amount: number | string, decimals?: number) => string
  formatDate: (dateStr: string | Date) => string
  
  // Monetization & Customization State
  subscriptionTier: "FREE" | "PRO"
  foundingNote: string | null
  /** PRO features are unlocked, either by the account's own PRO or by the promo */
  isPro: boolean
  /** The account holds PRO itself. Use this for anything about billing */
  isPaidPro: boolean
  /** A Stripe subscription exists, even if its last payment failed */
  hasSubscription: boolean
  /** When PRO ends, if the user has cancelled but still has paid time left */
  proEndsAt: string | null
  isAdmin: boolean
  aiProvider: string
  customApiKey: string
  decayWeight: number
  paycheckKeyword: string
  upgradeToPro: () => Promise<void>
  cancelPro: (surveyData?: { reason?: string; feedback?: string }) => Promise<void>
  claimProDiscount: () => Promise<void>
  resumePro: () => Promise<void>
  syncSubscription: () => Promise<void>
  openStripePortal: () => Promise<void>
  openStripeManageDrawer: () => Promise<void>
  
  isPrivacyMode: boolean
  setPrivacyMode: (val: boolean) => void
  isSidebarCollapsed: boolean
  setSidebarCollapsed: (val: boolean | ((prev: boolean) => boolean)) => void
  toggleSidebar: () => void
  isAuditPanelOpen: boolean
  setAuditPanelOpen: (val: boolean) => void
  activeTransactionId: string | null
  setActiveTransactionId: (id: string | null) => void
  systemLatency: number
  nodeStatus: "ONLINE" | "SYNCHRONIZING" | "OFFLINE"
  refreshData: () => void
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>

  // Global settings modal state
  isSettingsOpen: boolean
  setSettingsOpen: (val: boolean) => void
  settingsActiveTab: string
  setSettingsActiveTab: (val: string) => void
  isSubscriptionOnly: boolean
  setSubscriptionOnly: (val: boolean) => void

  // Display & Chart Geometry Preferences
  chartCurve: "natural" | "monotone" | "linear" | "stepAfter"
  setChartCurve: (curve: "natural" | "monotone" | "linear" | "stepAfter") => void

  // Feedback & Bug Reporting Drawer
  isFeedbackOpen: boolean
  setFeedbackOpen: (val: boolean) => void
  openFeedbackDrawer: (category?: string, context?: string) => void
}

export type ChartCurveType = "natural" | "monotone" | "linear" | "stepAfter"

const SystemContext = createContext<SystemContextType | undefined>(undefined)

export function SystemProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<any | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const [isPrivacyMode, setPrivacyModeState] = useState<boolean>(false)

  useEffect(() => {
    try {
      if (localStorage.getItem("veril_privacy_mode") === "true") {
        setPrivacyModeState(true)
      }
    } catch {}
  }, [])

  const setPrivacyMode = useCallback((val: boolean | ((prev: boolean) => boolean)) => {
    setPrivacyModeState((prev) => {
      const next = typeof val === "function" ? val(prev) : val
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("veril_privacy_mode", next ? "true" : "false")
        } catch {}
      }
      return next
    })
  }, [])
  
  // Trading 212 style: turn the screen down to hide or show balances
  useMotionPrivacy({ isPrivacyMode, setPrivacyMode })
  
  const [isSidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [chartCurve, setChartCurveState] = useState<ChartCurveType>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("veril_chart_curve")
        if (saved && ["stepAfter", "natural", "monotone", "linear"].includes(saved)) {
          return saved as ChartCurveType
        }
      } catch {}
    }
    return "stepAfter"
  })

  // Load chart curve preference from localStorage / profile (defaults to stepAfter)
  useEffect(() => {
    try {
      const saved = localStorage.getItem("veril_chart_curve")
      if (saved && ["stepAfter", "natural", "monotone", "linear"].includes(saved)) {
        setChartCurveState(saved as ChartCurveType)
      } else if (profile?.chart_curve && ["stepAfter", "natural", "monotone", "linear"].includes(profile.chart_curve)) {
        setChartCurveState(profile.chart_curve as ChartCurveType)
        localStorage.setItem("veril_chart_curve", profile.chart_curve)
      } else {
        setChartCurveState("stepAfter")
      }
    } catch {}
  }, [profile?.chart_curve])

  const setChartCurve = (newCurve: ChartCurveType) => {
    setChartCurveState(newCurve)
    try {
      localStorage.setItem("veril_chart_curve", newCurve)
    } catch {}
    if (user?.id) {
      supabase
        .from('profiles')
        .update({ chart_curve: newCurve })
        .eq('id', user.id)
        .then(() => {})
    }
  }

  const toggleSidebar = () => {
    setSidebarCollapsed(prev => {
      const next = !prev
      try {
        localStorage.setItem("veril_sidebar_collapsed", next ? "true" : "false")
      } catch {}
      return next
    })
  }
  const [isAuditPanelOpen, setAuditPanelOpen] = useState(false)
  const [activeTransactionId, setActiveTransactionId] = useState<string | null>(null)
  const [systemLatency, setSystemLatency] = useState(12)
  const [nodeStatus, setNodeStatus] = useState<"ONLINE" | "SYNCHRONIZING" | "OFFLINE">("ONLINE")

  // Global settings modal state
  const [isSettingsOpen, setSettingsOpen] = useState(false)
  const [settingsActiveTab, setSettingsActiveTab] = useState("preferences")
  const [isSubscriptionOnly, setSubscriptionOnly] = useState(false)

  // Feedback & Bug Reporting Drawer state
  const [feedbackState, setFeedbackState] = useState<{
    isOpen: boolean
    category: string
    context: string
  }>({
    isOpen: false,
    category: "general",
    context: "",
  })

  const openFeedbackDrawer = (category: string = "general", context: string = "") => {
    setFeedbackState({
      isOpen: true,
      category,
      context,
    })
  }

  const setFeedbackOpen = (val: boolean) => {
    setFeedbackState(prev => ({ ...prev, isOpen: val }))
  }

  // Auth initialization
  useEffect(() => {
    let isMounted = true

    const initAuth = async () => {
      try {
        try {
          const cached = localStorage.getItem("veril_cached_profile")
          if (cached && isMounted) setProfile(JSON.parse(cached))
        } catch {}

        let { data: { session } } = await supabase.auth.getSession()
        if (!isMounted) return

        // Native APK resilience: Android WebView can evict cookies if killed before CookieManager flushes.
        // Restore session seamlessly from localStorage backup ONLY on native Capacitor platforms (never expose tokens in web localStorage).
        if (!session && typeof window !== "undefined" && Capacitor.isNativePlatform()) {
          try {
            const rawBackup = localStorage.getItem("veril_native_session_backup")
            if (rawBackup) {
              const parsed = JSON.parse(rawBackup)
              if (parsed?.access_token && parsed?.refresh_token) {
                const { data: restored, error: restoreErr } = await supabase.auth.setSession({
                  access_token: parsed.access_token,
                  refresh_token: parsed.refresh_token,
                })
                if (!restoreErr && restored?.session) {
                  session = restored.session
                } else {
                  localStorage.removeItem("veril_native_session_backup")
                }
              }
            }
          } catch {}
        }

        if (session?.access_token && session?.refresh_token && typeof window !== "undefined" && Capacitor.isNativePlatform()) {
          try {
            localStorage.setItem("veril_native_session_backup", JSON.stringify({
              access_token: session.access_token,
              refresh_token: session.refresh_token,
            }))
          } catch {}
        }

        setSession(session)
        setUser(session?.user || null)
        
        if (session?.user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .single()
          if (isMounted && profile) {
            setProfile(profile)
            try {
              localStorage.setItem("veril_cached_profile", JSON.stringify(profile))
            } catch {}

            // Silent native Android device sync
            if (BankSyncPlugin && session.user.id) {
              const currentOrigin = typeof window !== "undefined" && window.location.origin.startsWith("http")
                ? window.location.origin
                : "https://getveril.com"
              BankSyncPlugin.setSyncContext({
                userId: session.user.id,
                baseUrl: currentOrigin
              }).catch(() => {})
            }

            // Silent timezone auto-sync for precision morning notifications
            try {
              const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
              if (userTimezone && profile.timezone !== userTimezone) {
                (async () => {
                  try {
                    await supabase
                      .from('profiles')
                      .update({ timezone: userTimezone })
                      .eq('id', session.user.id)
                  } catch {}
                })()
              }
            } catch {}

            // Eagerly sync 24H portfolio widget in background
            syncPortfolioWidgetGlobal(getCurrencySymbol(profile?.currency || "EUR"))
          }
        } else {
          try {
            localStorage.removeItem("veril_cached_profile")
          } catch {}
        }
      } catch (err) {
        console.warn("[Auth Init Error]:", err)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    initAuth()

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!isMounted) return
      // Skip duplicate INITIAL_SESSION event already handled by initAuth() (avoids 2x profile fetch on boot)
      if (event === "INITIAL_SESSION") return

      if (session?.access_token && session?.refresh_token && typeof window !== "undefined" && Capacitor.isNativePlatform()) {
        try {
          localStorage.setItem("veril_native_session_backup", JSON.stringify({
            access_token: session.access_token,
            refresh_token: session.refresh_token,
          }))
        } catch {}
      } else if (event === "SIGNED_OUT" && typeof window !== "undefined") {
        try {
          localStorage.removeItem("veril_native_session_backup")
        } catch {}
      }

      setSession(session)
      setUser(session?.user || null)

      if (session?.user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', session.user.id)
          .single()
        if (isMounted && profile) {
          setProfile(profile)
          try {
            localStorage.setItem("veril_cached_profile", JSON.stringify(profile))
          } catch {}

          // Silent native Android device sync
          if (BankSyncPlugin && session.user.id) {
            BankSyncPlugin.setSyncContext({
              userId: session.user.id,
              baseUrl: "https://getveril.com"
            }).catch(() => {})
          }

          // Eagerly sync 24H portfolio widget in background
          syncPortfolioWidgetGlobal(getCurrencySymbol(profile?.currency || "EUR"))

          // Silent timezone auto-sync for precision morning notifications
          try {
            const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
            if (userTimezone && profile.timezone !== userTimezone) {
              (async () => {
                try {
                  await supabase
                    .from('profiles')
                    .update({ timezone: userTimezone })
                    .eq('id', session.user.id)
                } catch {}
              })()
            }
          } catch {}
        }
      } else {
        if (isMounted) {
          setProfile(null)
          try {
            localStorage.removeItem("veril_cached_profile")
          } catch {}
        }
      }
      if (isMounted) setIsLoading(false)
    })

    // Capacitor Deep Linking Handler (appUrlOpen) for Native OAuth return from Chrome Custom Tab
    let appUrlListener: any = null
    let appStateListener: any = null
    if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
      App.addListener("appUrlOpen", async (event: { url: string }) => {
        try {
          if (event.url.includes("auth/callback") || event.url.includes("code=") || event.url.includes("access_token=") || event.url.includes(NATIVE_APP_ID)) {
            // Close the Chrome Custom Tab / ASWebAuthenticationSession cleanly
            import("@capacitor/browser").then(({ Browser }) => Browser.close().catch(() => {})).catch(() => {})

            // 1. Hydrate WebView session directly from hash fragment tokens handed off by /auth/callback?source=capacitor
            const hashIdx = event.url.indexOf("#")
            if (hashIdx !== -1) {
              const hashParams = new URLSearchParams(event.url.slice(hashIdx + 1))
              const accessToken = hashParams.get("access_token")
              const refreshToken = hashParams.get("refresh_token")
              if (accessToken && refreshToken) {
                const { data, error } = await supabase.auth.setSession({
                  access_token: accessToken,
                  refresh_token: refreshToken,
                })
                if (!error && data.session) {
                  setSession(data.session)
                  setUser(data.session.user)
                  window.location.href = "/"
                  return
                }
              }
            }

            // 2. Fallback: exchange PKCE ?code= if returned directly
            const queryIdx = event.url.indexOf("?")
            if (queryIdx !== -1) {
              const queryEnd = hashIdx !== -1 && hashIdx > queryIdx ? hashIdx : event.url.length
              const queryParams = new URLSearchParams(event.url.slice(queryIdx + 1, queryEnd))
              const code = queryParams.get("code")
              if (code) {
                const { data, error } = await supabase.auth.exchangeCodeForSession(code)
                if (!error && data.session) {
                  setSession(data.session)
                  setUser(data.session.user)
                  window.location.href = "/"
                  return
                }
              }
            }

            // 3. Final fallback: check existing WebView session
            const { data: { session } } = await supabase.auth.getSession()
            if (session) {
              setSession(session)
              setUser(session.user)
              window.location.href = "/"
            }
          }
        } catch (e) {
          console.error("Deep link parse error:", e)
        }
      }).then((handle) => {
        appUrlListener = handle
      })

      // Sync 24H portfolio widgets on app resume
      App.addListener("appStateChange", (state: { isActive: boolean }) => {
        if (state.isActive) {
          syncPortfolioWidgetGlobal(currencySymbol)
        }
      }).then((handle) => {
        appStateListener = handle
      })
    }

    return () => {
      isMounted = false
      subscription.unsubscribe()
      if (appUrlListener) appUrlListener.remove()
      if (appStateListener) appStateListener.remove()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Tablet auto-collapse & localStorage preference sync
  useEffect(() => {
    if (typeof window === "undefined") return

    try {
      const saved = localStorage.getItem("veril_sidebar_collapsed")
      if (saved !== null) {
        setSidebarCollapsed(saved === "true")
      } else if (window.innerWidth >= 768 && window.innerWidth < 1024) {
        setSidebarCollapsed(true)
      }
    } catch {}

    const handleResize = () => {
      try {
        const saved = localStorage.getItem("veril_sidebar_collapsed")
        if (saved === null) {
          if (window.innerWidth >= 768 && window.innerWidth < 1024) {
            setSidebarCollapsed(true)
          } else if (window.innerWidth >= 1024) {
            setSidebarCollapsed(false)
          }
        }
      } catch {}
    }

    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [])

  const refreshData = () => {
    setNodeStatus("SYNCHRONIZING")
    router.refresh()
    setTimeout(() => setNodeStatus("ONLINE"), 800)
  }

  const refreshProfile = async () => {
    if (!user) return
    const { data: updatedProfile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single()
    if (updatedProfile) {
      setProfile(updatedProfile)
      try {
        localStorage.setItem("veril_cached_profile", JSON.stringify(updatedProfile))
      } catch {}
    }
  }

  const signOut = async () => {
    try {
      localStorage.removeItem("veril_cached_profile")
      localStorage.removeItem("veril_native_session_backup")
    } catch {}
    // Only end this device's session. The default scope ("global") also signs out
    // every other browser and phone on the account.
    await supabase.auth.signOut({ scope: "local" })
    router.push('/login')
  }

  // Stable nominal latency (removed 5s artificial jitter timer that triggered global re-renders)

  const currency = profile?.currency || "EUR"
  const language = profile?.language || "en-US"
  const currencySymbol = getCurrencySymbol(currency)
  const isPro = hasProAccess(profile)
  const isPaidPro = hasActivePro(profile)
  const subscriptionTier: "FREE" | "PRO" = isPaidPro ? "PRO" : "FREE"
  const hasSubscription = Boolean(profile?.stripe_subscription_id)
  const proEndsAt: string | null =
    isPaidPro && profile?.subscription_cancel_at_period_end ? profile.pro_expires_at : null
  // PRO given to one of the first 100 accounts: nothing to manage or cancel
  const foundingNote =
    isPaidPro && !hasSubscription && profile?.founding_number
      ? `Founding member #${profile.founding_number} · PRO free until ${new Date(profile.pro_expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`
      : null
  const isAdmin = profile?.is_admin === true || profile?.role === "admin" || profile?.role === "super_admin"
  const aiProvider = profile?.ai_provider || "gemini"
  const customApiKey = profile?.custom_api_key || ""
  const decayWeight = profile?.decay_weight !== undefined ? Number(profile.decay_weight) : 0.0462
  const paycheckKeyword = profile?.paycheck_keyword || "SALARY"

  const [stripeModalState, setStripeModalState] = useState<{
    isOpen: boolean
    clientSecret: string
    amountFormatted: string
  }>({
    isOpen: false,
    clientSecret: "",
    amountFormatted: "",
  })

  const upgradeToPro = async () => {
    if (!user) {
      toast.error("Please log in to manage your subscription")
      return
    }
    try {
      const res = await fetch('/api/stripe/create-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      })
      const data = await res.json()

      if (res.ok && data.clientSecret) {
        const proPriceObj = getProPrice(currency)
        setStripeModalState({
          isOpen: true,
          clientSecret: data.clientSecret,
          amountFormatted: proPriceObj.formatted,
        })
        return
      }

      if (data.error && !data.error.includes("not configured")) {
        toast.error(data.error)
        return
      }

      // Dev fallback for unconfigured environment
      const fallbackRes = await fetch('/api/user/subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upgrade' })
      })
      const fallbackData = await fallbackRes.json()
      if (!fallbackRes.ok) throw new Error(fallbackData.error || "Failed to upgrade")

      toast.success("Welcome to Veril PRO! All advanced AI & predictive models unlocked.")
      await refreshProfile()
      refreshData()
    } catch (err: any) {
      toast.error(err.message || "Failed to upgrade tier")
    }
  }

  const cancelPro = async (surveyData?: { reason?: string; feedback?: string }) => {
    if (!user) {
      toast.error("Please log in to manage your subscription")
      return
    }
    try {
      const res = await fetch('/api/user/subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'cancel',
          reason: surveyData?.reason,
          feedback: surveyData?.feedback
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to cancel")

      toast.success(
        data.accessUntil
          ? `PRO cancelled. You keep access until ${formatDt(data.accessUntil, language)}.`
          : "Veril PRO subscription cancelled. Returned to Core Base Tier."
      )
      await refreshProfile()
      refreshData()
    } catch (err: any) {
      toast.error(err.message || "Failed to cancel subscription")
    }
  }

  const postSubscriptionAction = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/user/subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || "Failed to update subscription")
    return data
  }

  // Applies to the existing subscription, so there is no payment step
  const claimProDiscount = async () => {
    try {
      const data = await postSubscriptionAction({ action: 'claim_discount' })
      toast.success(data.message)
      await refreshProfile()
    } catch (err: any) {
      toast.error(err.message || "Failed to apply discount")
    }
  }

  const resumePro = async () => {
    try {
      const data = await postSubscriptionAction({ action: 'resume' })
      toast.success(data.message)
      await refreshProfile()
    } catch (err: any) {
      toast.error(err.message || "Failed to resume subscription")
    }
  }

  // Pulls the latest state from Stripe instead of waiting for the webhook
  const syncSubscription = async () => {
    try {
      await postSubscriptionAction({ action: 'sync' })
    } catch (err) {
      console.warn("[Billing] Sync failed, the webhook will update the account:", err)
    }
    await refreshProfile()
    refreshData()
  }

  // PayPal and some bank checks leave the app and come back to /system?payment=success.
  // Read during the first render, because /system redirects before the user has loaded.
  const [returnedFromPayment] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("payment") === "success"
  )
  const userId = user?.id
  useEffect(() => {
    if (userId && returnedFromPayment) syncSubscription()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const [stripeManageState, setStripeManageState] = useState<{
    isOpen: boolean
    clientSecret: string
  }>({
    isOpen: false,
    clientSecret: "",
  })

  const openStripeManageDrawer = async () => {
    if (!user) {
      toast.error("Please log in to manage your subscription")
      return
    }
    try {
      const res = await fetch('/api/stripe/create-setup-intent', { method: 'POST' })
      const data = await res.json()

      if (res.ok && data.clientSecret) {
        setStripeManageState({
          isOpen: true,
          clientSecret: data.clientSecret,
        })
        return
      }

      if (data.error && !data.error.includes("not configured")) {
        toast.error(data.error)
        return
      }

      toast.info("Stripe Billing Portal is unconfigured. Add your STRIPE_SECRET_KEY to .env to enable portal access.")
    } catch {
      toast.info("Stripe Billing Portal is unconfigured. Add your STRIPE_SECRET_KEY to .env to enable portal access.")
    }
  }

  const openStripePortal = async () => {
    if (!user) {
      toast.error("Please log in to manage your subscription")
      return
    }
    try {
      const res = await fetch('/api/stripe/portal', { method: 'POST' })
      const contentType = res.headers.get("content-type") || ""

      if (contentType.includes("application/json")) {
        const data = await res.json()
        if (res.ok && data.url) {
          window.location.href = data.url
          return
        }
        if (data.error) {
          toast.info(data.error)
          return
        }
      }

      toast.info("Stripe Billing Portal is unconfigured. Add your STRIPE_SECRET_KEY to .env to enable portal access.")
    } catch {
      toast.info("Stripe Billing Portal is unconfigured. Add your STRIPE_SECRET_KEY to .env to enable portal access.")
    }
  }

  const formatCurrency = (amount: number | string, decimals: number = 2) => {
    return formatCurr(amount, currency, decimals)
  }

  const formatDate = (dateStr: string | Date) => {
    return formatDt(dateStr, language)
  }

  const contextValue = useMemo(() => ({
    user,
    session,
    profile,
    isLoading,
    currency,
    language,
    currencySymbol,
    formatCurrency,
    formatDate,
    subscriptionTier,
    isPro,
    isPaidPro,
    foundingNote,
    hasSubscription,
    proEndsAt,
    isAdmin,
    aiProvider,
    customApiKey,
    decayWeight,
    paycheckKeyword,
    upgradeToPro,
    cancelPro,
    claimProDiscount,
    resumePro,
    syncSubscription,
    openStripePortal,
    openStripeManageDrawer,
    isPrivacyMode,
    setPrivacyMode,
    isSidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebar,
    isAuditPanelOpen,
    setAuditPanelOpen,
    activeTransactionId,
    setActiveTransactionId,
    systemLatency,
    nodeStatus,
    refreshData,
    refreshProfile,
    signOut,
    isSettingsOpen,
    setSettingsOpen,
    settingsActiveTab,
    setSettingsActiveTab,
    isSubscriptionOnly,
    setSubscriptionOnly,
    chartCurve,
    setChartCurve,
    isFeedbackOpen: feedbackState.isOpen,
    setFeedbackOpen,
    openFeedbackDrawer,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [
    user, session, profile, isLoading, currency, language, currencySymbol,
    subscriptionTier, isPro, isPaidPro, hasSubscription, proEndsAt, isAdmin, aiProvider, customApiKey, decayWeight, paycheckKeyword,
    isPrivacyMode, isSidebarCollapsed, isAuditPanelOpen, activeTransactionId,
    systemLatency, nodeStatus, isSettingsOpen, settingsActiveTab, isSubscriptionOnly,
    chartCurve, feedbackState.isOpen
  ])

  return (
    <SystemContext.Provider value={contextValue}>
      {children}
      {stripeModalState.isOpen && (
        <StripePaymentModal
          isOpen={stripeModalState.isOpen}
          onClose={() => setStripeModalState(prev => ({ ...prev, isOpen: false }))}
          clientSecret={stripeModalState.clientSecret}
          amountFormatted={stripeModalState.amountFormatted}
        />
      )}
      {stripeManageState.isOpen && (
        <StripeManageDrawer
          isOpen={stripeManageState.isOpen}
          onClose={() => setStripeManageState(prev => ({ ...prev, isOpen: false }))}
          clientSecret={stripeManageState.clientSecret}
        />
      )}
      {feedbackState.isOpen && (
        <FeedbackDrawer
          isOpen={feedbackState.isOpen}
          onClose={() => setFeedbackState(prev => ({ ...prev, isOpen: false }))}
          initialCategory={feedbackState.category}
          initialContext={feedbackState.context}
        />
      )}
    </SystemContext.Provider>
  )
}

export function useSystem() {
  const context = useContext(SystemContext)
  if (context === undefined) {
    throw new Error("useSystem must be used within a SystemProvider")
  }
  return context
}
