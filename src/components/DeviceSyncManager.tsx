"use client"

import { RestrictedSettingsHelp } from "@/components/RestrictedSettingsHelp"
import { syncDeviceContext } from "@/lib/device-context"
import React, { useState, useEffect, useMemo } from "react"
import { NATIVE_BANK_SYNC } from "@/lib/native-app"
import { 
  Smartphone, Apple, Check, Copy, ShieldCheck, 
  Terminal, Search, Filter, RotateCcw, Laptop, Layers, Bell, Send, Building2
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import { ProLockOverlay } from "@/components/ProLockOverlay"
import { Skeleton } from "@/components/ui/skeleton"
import { useSystem } from "@/lib/SystemContext"
import { askToNotify } from "@/lib/ask-to-notify"
import { useWebPush } from "@/hooks/useWebPush"
import { Capacitor, registerPlugin } from "@capacitor/core"
import { cn } from "@/lib/utils"
import { AdvancedSection } from "@/components/ui/advanced-section"

interface DeviceSyncManagerProps {
  user?: any
  isPro?: boolean
  isLoading?: boolean
  onUpgradeClick?: () => void
  compact?: boolean
}

function AndroidIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg 
      className={className} 
      viewBox="0 0 24 24" 
      fill="currentColor"
    >
      <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.551 0 .9993.4482.9993.9993.0001.5511-.4483.9997-.9993.9997m-11.046 0c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.5511 0 .9993.4482.9993.9993 0 .5511-.4482.9997-.9993.9997m11.4045-6.02l1.9973-3.4592a.416.416 0 00-.1521-.5676.416.416 0 00-.5676.1521l-2.0223 3.503C15.5802 8.4111 13.8402 8 12 8s-3.5802.4111-5.1368 1.0504L4.841 5.5474a.416.416 0 00-.5676-.1521.416.416 0 00-.1521.5676l1.9973 3.4592C2.6889 11.1867 0 14.887 0 19.2h24c0-4.313-2.6889-8.0133-6.1185-9.8786" />
    </svg>
  )
}

function BankLogo({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  return (
    <div className={cn("rounded-sm bg-secondary border border-border flex items-center justify-center font-mono text-[9px] font-bold text-muted-foreground", className)}>
      {name.slice(0, 2).toUpperCase()}
    </div>
  )
}

import { BANKING_APPS_REGISTRY } from "@/lib/banking-apps-registry"
import { t as tr } from "@/lib/i18n"

const PRESET_BANK_APPS = BANKING_APPS_REGISTRY

function BankIconBadge({ domain, name }: { domain?: string; name: string }) {
  const [hasError, setHasError] = useState(false)
  if (domain && !hasError) {
    return (
      <div className="h-6 w-6 rounded-md bg-secondary/40 border border-border shrink-0 flex items-center justify-center p-0.5 overflow-hidden shadow-xs relative">
        <img
          src={`https://www.google.com/s2/favicons?domain=${domain}&sz=128`}
          alt={name}
          loading="eager"
          className="h-full w-full object-contain rounded-xs"
          onError={() => setHasError(true)}
        />
      </div>
    )
  }
  return (
    <div className="h-6 w-6 rounded-md bg-secondary/50 border border-border shrink-0 flex items-center justify-center font-mono text-[9px] font-bold uppercase text-foreground shadow-xs">
      {name.slice(0, 2).toUpperCase()}
    </div>
  )
}

export const DeviceSyncManager = React.memo(function DeviceSyncManager({ user: propUser, isPro: propIsPro, isLoading: propIsLoading, onUpgradeClick, compact = false }: DeviceSyncManagerProps) {
  const { user: sysUser, profile, isPro: sysIsPro, isLoading: sysIsLoading } = useSystem()
  const user = propUser || sysUser
  const isPro = propIsPro !== undefined ? propIsPro : sysIsPro
  const isLoading = propIsLoading !== undefined ? propIsLoading : sysIsLoading

  // Super user check
  const isSuperUser = profile?.is_admin === true || 
                      profile?.role === "admin" || 
                      profile?.role === "super_user" || 
                      profile?.username?.toLowerCase()?.includes("quinha") || 
                      profile?.username?.toLowerCase()?.includes("admin") || 
                      user?.email?.toLowerCase()?.includes("quinha") || 
                      user?.email?.toLowerCase()?.includes("admin") || 
                      process.env.NODE_ENV === "development"

  // Device & OS Detection
  const [detectedOS, setDetectedOS] = useState<"android" | "ios" | "desktop">("android")
  const [activePlatform, setActivePlatform] = useState<"android" | "ios" | "macrodroid">("android")

  useEffect(() => {
    if (typeof window !== "undefined") {
      const ua = navigator.userAgent || navigator.vendor || (window as any).opera || ""
      if (/iPhone|iPad|iPod/i.test(ua)) {
        setDetectedOS("ios")
        setActivePlatform("ios")
      } else if (/Android/i.test(ua)) {
        setDetectedOS("android")
        setActivePlatform("android")
      } else if (/Macintosh|Mac OS X/i.test(ua)) {
        // macOS - treat as Apple ecosystem default for shortcuts or desktop
        setDetectedOS("ios")
        setActivePlatform("ios")
      } else {
        setDetectedOS("desktop")
        setActivePlatform("android")
      }
    }
  }, [])

  // Bank Filter and Selection State
  const [selectedBanks, setSelectedBanks] = useState<string[]>([])
  const [bankSearchQuery, setBankSearchQuery] = useState("")
  const [customBankInput, setCustomBankInput] = useState("")
  const [customBanks, setCustomBanks] = useState<string[]>([])
  const [installedApps, setInstalledApps] = useState<{ name: string; packageName: string; isFinance: boolean }[]>([])
  const [hasNotificationAccess, setHasNotificationAccess] = useState<boolean>(false)
  useEffect(() => { if (hasNotificationAccess) askToNotify() }, [hasNotificationAccess])
  const [isLoadingNativeApps, setIsLoadingNativeApps] = useState<boolean>(false)
  const [isSyncingNotifications, setIsSyncingNotifications] = useState<boolean>(false)

  // Load saved bank selections & scan native installed apps on Android device
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(`veril_monitored_banks_${user?.id || "default"}`)
      if (saved) {
        try {
          const parsed = JSON.parse(saved)
          if (Array.isArray(parsed)) setSelectedBanks(parsed)
        } catch {}
      }

      // Check native Capacitor platform
      if (Capacitor.isNativePlatform()) {
        const BankSync = registerPlugin<any>(NATIVE_BANK_SYNC)
        if (BankSync) {
          BankSync.isNotificationAccessGranted().then((res: any) => {
            setHasNotificationAccess(!!res.granted)
          }).catch(() => {})

          setIsLoadingNativeApps(true)
          BankSync.getInstalledApps().then((res: any) => {
            if (res?.apps && Array.isArray(res.apps)) {
              // Sort finance apps first, then alphabetically
              const sorted = [...res.apps].sort((a, b) => {
                if (a.isFinance && !b.isFinance) return -1
                if (!a.isFinance && b.isFinance) return 1
                return a.name.localeCompare(b.name)
              })
              setInstalledApps(sorted)
            }
          }).catch((err: any) => {
            console.error("Failed to load native apps:", err)
          }).finally(() => {
            setIsLoadingNativeApps(false)
          })

          BankSync.getSelectedBankPackages().then((res: any) => {
            if (res?.packages && Array.isArray(res.packages) && res.packages.length > 0) {
              setSelectedBanks(res.packages)
            }
          }).catch(() => {})

          // Also scans the notification shade once the context is saved
          syncDeviceContext(user.id).catch(() => {})
        }
      }
    }
  }, [user?.id])

  // Persist selections
  const saveSelectedBanks = (newBanks: string[]) => {
    setSelectedBanks(newBanks)
    if (typeof window !== "undefined") {
      localStorage.setItem(`veril_monitored_banks_${user?.id || "default"}`, JSON.stringify(newBanks))
    }
    if (Capacitor.isNativePlatform()) {
      const BankSync = registerPlugin<any>(NATIVE_BANK_SYNC)
      BankSync?.setSelectedBankPackages({ 
        packages: newBanks,
      }).catch(() => {})
    }
  }

  const handleOpenNativeSettings = () => {
    if (Capacitor.isNativePlatform()) {
      const BankSync = registerPlugin<any>(NATIVE_BANK_SYNC)
      BankSync?.openNotificationAccessSettings().then(() => {
        toast.info(tr("Enable Veril in Device & App Notifications settings."))
      }).catch(() => {
        toast.error(tr("Could not open system notification settings automatically."))
      })
    }
  }

  const handleSyncActiveNotifications = async () => {
    if (!Capacitor.isNativePlatform()) {
      toast.info(tr("Active notification scanning is enabled on Android native app."))
      return
    }
    setIsSyncingNotifications(true)
    try {
      const BankSync = registerPlugin<any>(NATIVE_BANK_SYNC)
      const res = await BankSync?.syncActiveNotifications?.()
      if (res?.success) {
        if (res.processedCount > 0) {
          toast.success(tr("Captured {processedCount} missed bank alert(s)!", { processedCount: res.processedCount }))
        } else {
          toast.success(tr("Active bank alerts up to date."))
        }
      } else {
        toast.info(tr("Notification scan complete."))
      }
    } catch (err: any) {
      console.error("Failed to sync notifications:", err)
      toast.error(tr("Could not scan active notifications."))
    } finally {
      setIsSyncingNotifications(false)
    }
  }

  const [deviceSyncToken, setDeviceSyncToken] = useState<string>("")

  useEffect(() => {
    if (!user?.id) return
    let active = true
    fetch("/api/user/sync-token")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.token) {
          setDeviceSyncToken(data.token)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [user?.id])

  const baseUrl = typeof window !== 'undefined' 
    ? window.location.origin 
    : 'https://getveril.com'

  const tokenQuery = deviceSyncToken ? `&secret=${encodeURIComponent(deviceSyncToken)}` : ""
  const productionEndpoint = `${baseUrl}/api/transactions/device-push?userId=${user?.id || ""}${tokenQuery}`
  const legacyMacrodroidEndpoint = `${baseUrl}/api/transactions/macrodroid?userId=${user?.id || ""}${tokenQuery}`

  const {
    isSupported: isPushSupported,
    isSubscribed: isPushSubscribed,
    isLoading: isPushLoading,
    subscribe: subscribePush,
    unsubscribe: unsubscribePush,
    sendTestNotification: sendTestPush
  } = useWebPush()

  const toggleBankSelection = (bankId: string) => {
    if (selectedBanks.includes(bankId)) {
      saveSelectedBanks(selectedBanks.filter(id => id !== bankId))
    } else {
      saveSelectedBanks([...selectedBanks, bankId])
    }
  }

  const handleAddCustomBank = (e: React.FormEvent) => {
    e.preventDefault()
    if (!customBankInput.trim()) return
    const trimmed = customBankInput.trim()
    if (!customBanks.includes(trimmed)) {
      setCustomBanks([...customBanks, trimmed])
      saveSelectedBanks([...selectedBanks, trimmed])
      setCustomBankInput("")
      toast.success(tr("Custom banking app registered"))
    }
  }

  const handleCopyUrl = (url: string, label: string) => {
    navigator.clipboard.writeText(url)
    toast.success(tr("{label} copied to clipboard!", { label: label }))
  }

  const [appScopeTab, setAppScopeTab] = useState<"finance" | "all">("finance")

  // Count finance vs all apps
  const financeAppsCount = useMemo(() => {
    if (installedApps.length > 0) {
      return installedApps.filter(a => a.isFinance).length
    }
    return PRESET_BANK_APPS.length
  }, [installedApps])

  const allAppsCount = useMemo(() => {
    if (installedApps.length > 0) {
      return installedApps.length
    }
    return PRESET_BANK_APPS.length
  }, [installedApps])

  // Filtered Banks strictly by Search Query, Scope Tab & Real Device Installed Apps
  const displayBanks = useMemo(() => {
    if (installedApps.length > 0) {
      const source = appScopeTab === "finance" 
        ? installedApps.filter(app => app.isFinance)
        : installedApps

      return source.map(app => {
        const matchingPreset = PRESET_BANK_APPS.find(p => p.package === app.packageName || p.name.toLowerCase() === app.name.toLowerCase())
        return {
          id: app.packageName,
          name: app.name,
          package: app.packageName,
          region: app.isFinance ? "Finance / Bank" : "Device App",
          domain: matchingPreset?.domain || "app",
          isFinance: app.isFinance,
          isInstalledOnDevice: true
        }
      })
    }
    return PRESET_BANK_APPS.map(b => ({ ...b, isFinance: true, isInstalledOnDevice: false }))
  }, [installedApps, appScopeTab])

  const filteredBanks = useMemo(() => {
    if (!bankSearchQuery.trim()) return displayBanks
    const q = bankSearchQuery.toLowerCase()
    return displayBanks.filter(bank => 
      bank.name.toLowerCase().includes(q) || 
      bank.package.toLowerCase().includes(q)
    )
  }, [bankSearchQuery, displayBanks])

  const handleSelectAllVisible = () => {
    const visibleIds = filteredBanks.map(b => b.id)
    const combined = Array.from(new Set([...selectedBanks, ...visibleIds]))
    saveSelectedBanks(combined)
    toast.success(tr("Selected all {length} visible banking apps", { length: visibleIds.length }))
  }

  const handleClearSelection = () => {
    saveSelectedBanks([])
    toast.info(tr("Cleared bank app selection"))
  }

  const showPlatformSwitcher = isSuperUser || detectedOS === "desktop"

  return (
    <div className="space-y-4 font-sans">
      {/* 1. PUSH ALERTS — Primary Feature at the Top */}
      <div className="p-4 surface-instrument rounded-xl space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-foreground/[0.06] dark:bg-white/[0.06] border border-border dark:border-white/[0.08] flex items-center justify-center shrink-0">
              <Bell className="h-4 w-4 text-foreground" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-semibold text-foreground">{tr("Push Alerts")}</h4>
                <span className={cn(
                  "inline-flex items-center justify-center h-5 px-2 rounded-full text-[10px] font-medium border leading-none",
                  isPushSubscribed
                    ? "text-emerald-500 bg-emerald-500/10 border-emerald-500/30"
                    : "text-muted-foreground bg-secondary/80 border-border"
                )}>
                  {isPushSubscribed ? tr("On") : tr("Off")}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-snug">{tr("Instant alerts for new purchases, budget warnings, and renewals.")}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isPushSubscribed ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={sendTestPush}
                className="flex-1 h-9 rounded-lg border-border dark:border-white/[0.1] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.07] dark:hover:bg-white/[0.07] text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Send className="h-3.5 w-3.5" />{tr(" Send Test Alert")}</Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPushLoading}
                onClick={unsubscribePush}
                className="h-9 px-3 rounded-lg border-border dark:border-white/[0.1] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.07] dark:hover:bg-white/[0.07] text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              >{tr("Turn Off")}</Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={isPushLoading}
              onClick={subscribePush}
              className="w-full h-10 rounded-lg bg-foreground text-background hover:bg-foreground/90 text-xs font-semibold cursor-pointer"
            >
              {isPushLoading ? tr("Enabling...") : tr("Enable Push Alerts")}
            </Button>
          )}
        </div>
      </div>

      {/* 2. Platform Switcher (clean segmented pill) */}
      {showPlatformSwitcher ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 surface-well rounded-xl p-1 border border-border/60">
          <button
            type="button"
            onClick={() => setActivePlatform("android")}
            className={cn(
              "h-8 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer",
              activePlatform === "android"
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04]"
            )}
          >
            <AndroidIcon className="h-3.5 w-3.5" />
            <span>{tr("Android")}</span>
          </button>

          <button
            type="button"
            onClick={() => setActivePlatform("ios")}
            className={cn(
              "h-8 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer",
              activePlatform === "ios"
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04]"
            )}
          >
            <Apple className="h-3.5 w-3.5" />
            <span>{tr("iPhone (Apple Pay)")}</span>
          </button>

          {isSuperUser && (
            <button
              type="button"
              onClick={() => setActivePlatform("macrodroid")}
              className={cn(
                "h-8 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer col-span-2 sm:col-span-1",
                activePlatform === "macrodroid"
                  ? "bg-foreground text-background shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04]"
              )}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>{tr("Advanced")}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between px-3.5 py-2.5 surface-instrument rounded-xl text-xs">
          <div className="flex items-center gap-2">
            {detectedOS === "ios" ? (
              <>
                <Apple className="h-4 w-4 text-foreground" />
                <span className="font-semibold text-foreground">{tr("iPhone Auto-Capture")}</span>
              </>
            ) : (
              <>
                <AndroidIcon className="h-4 w-4 text-emerald-500" />
                <span className="font-semibold text-foreground">{tr("Android Auto-Capture")}</span>
              </>
            )}
          </div>
          <span className="text-[11px] font-medium text-muted-foreground">{tr("Ready")}</span>
        </div>
      )}

      {isLoading ? (
        <div className="p-5 surface-instrument rounded-xl space-y-3">
          <Skeleton className="h-4 w-40 rounded-md" />
          <Skeleton className="h-4 w-full rounded-md" />
          <Skeleton className="h-20 w-full rounded-lg" />
        </div>
      ) : !isPro ? (
        <ProLockOverlay 
          title={tr("Auto-Capture (PRO)")}
          description={tr("Automatically log card purchases from your banking apps or Apple Pay in real time.")}
        />
      ) : (
        <div className="space-y-4">
          {activePlatform === "android" && (
            <div className="space-y-3.5">
              {Capacitor.isNativePlatform() && (
                <div className={cn(
                  "p-3.5 border rounded-xl flex items-center justify-between gap-3 transition-all",
                  hasNotificationAccess
                    ? "bg-emerald-500/10 border-emerald-500/30"
                    : "bg-amber-500/10 border-amber-500/30"
                )}>
                  <div className="min-w-0">
                    <span className={cn("text-xs font-semibold block", hasNotificationAccess ? "text-emerald-400" : "text-amber-300")}>
                      {hasNotificationAccess ? tr("Auto-Capture is Active") : tr("Allow Notification Access")}
                    </span>
                    <span className="text-[11px] text-muted-foreground block mt-0.5 leading-snug">
                      {hasNotificationAccess
                        ? tr("Logging purchases from your selected banking apps automatically.")
                        : tr("Turn on access in Android settings so Veril can log card purchases.")}
                    </span>
                  </div>
                  {hasNotificationAccess ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isSyncingNotifications}
                      onClick={handleSyncActiveNotifications}
                      className="h-9 px-3 text-xs font-medium bg-card/60 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/20 shrink-0 rounded-lg cursor-pointer flex items-center gap-1.5"
                    >
                      <RotateCcw className={cn("h-3.5 w-3.5", isSyncingNotifications && "animate-spin")} />
                      <span>{isSyncingNotifications ? tr("Checking...") : tr("Check Now")}</span>
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      onClick={handleOpenNativeSettings}
                      className="h-9 px-3.5 text-xs font-semibold bg-amber-500 text-black hover:bg-amber-400 shrink-0 rounded-lg cursor-pointer"
                    >{tr("Enable")}</Button>
                  )}
                </div>
              )}
              {Capacitor.isNativePlatform() && !hasNotificationAccess && <RestrictedSettingsHelp />}

              {/* Bank Picker Card */}
              <div className="p-4 surface-instrument rounded-xl space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-foreground block">
                      {installedApps.length > 0 ? tr("Choose Your Banking Apps") : tr("Select Your Banks")}
                    </span>
                    <span className="text-[11px] text-muted-foreground block mt-0.5 leading-snug">{tr("Veril only reads payment alerts from the apps you select. Personal messages and 2FA codes are never read.")}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="inline-flex items-center justify-center h-6 px-2 rounded-md border bg-secondary border-border text-[11px] font-medium text-foreground">
                      {tr("{0} selected", { "0": selectedBanks.length })}
                    </span>
                    {selectedBanks.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearSelection}
                        className="text-[11px] font-medium text-muted-foreground hover:text-destructive underline cursor-pointer"
                      >{tr("Clear")}</button>
                    )}
                  </div>
                </div>

                <div className="relative flex items-center">
                  <Search className="absolute left-3 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                  <Input
                    placeholder={tr("Search banks (Revolut, Santander, MB WAY...)")}
                    value={bankSearchQuery}
                    onChange={(e) => setBankSearchQuery(e.target.value)}
                    className="pl-9 text-xs h-10 rounded-lg bg-background/80 border-border dark:border-white/[0.1]"
                  />
                </div>

                {installedApps.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAppScopeTab("finance")}
                      className={cn(
                        "px-3 h-8 rounded-lg text-xs font-medium border cursor-pointer transition-all",
                        appScopeTab === "finance"
                          ? "bg-foreground border-foreground text-background"
                          : "bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground"
                      )}
                    >{tr("Banks (")}{financeAppsCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAppScopeTab("all")}
                      className={cn(
                        "px-3 h-8 rounded-lg text-xs font-medium border cursor-pointer transition-all",
                        appScopeTab === "all"
                          ? "bg-foreground border-foreground text-background"
                          : "bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground"
                      )}
                    >{tr("All Apps (")}{allAppsCount})
                    </button>
                  </div>
                )}

                {filteredBanks.length === 0 ? (
                  <div className="p-5 border border-dashed border-border dark:border-white/[0.14] rounded-xl bg-foreground/[0.02] dark:bg-white/[0.02] text-center space-y-2.5">
                    <div className="mx-auto w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <p className="text-xs font-semibold text-foreground">
                      {appScopeTab === "finance" ? tr("No banking apps found") : tr("No matching apps")}
                    </p>
                    <p className="text-[11px] text-muted-foreground max-w-xs mx-auto">
                      {appScopeTab === "finance"
                        ? tr("You can browse all installed apps on your phone or add your bank below.")
                        : tr("No apps matching \"{bankSearchQuery}\".", { bankSearchQuery: bankSearchQuery })}
                    </p>
                    {appScopeTab === "finance" && installedApps.length > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setAppScopeTab("all")}
                        className="text-xs font-medium h-8 rounded-lg border-border cursor-pointer"
                      >{tr("Show all ")}{allAppsCount}
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 max-h-[240px] overflow-y-auto">
                    {filteredBanks.map((bank) => {
                      const isSelected = selectedBanks.includes(bank.id)
                      return (
                        <button
                          type="button"
                          key={bank.id}
                          onClick={() => toggleBankSelection(bank.id)}
                          className={cn(
                            "p-2.5 border rounded-xl cursor-pointer transition-all flex items-center justify-between gap-2 text-left",
                            isSelected
                              ? "bg-foreground/[0.07] dark:bg-white/[0.07] border-foreground/80 ring-1 ring-foreground/50"
                              : "bg-foreground/[0.02] dark:bg-white/[0.02] border-border dark:border-white/[0.08] hover:bg-foreground/[0.05] dark:hover:bg-white/[0.05]"
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <BankIconBadge domain={bank.domain} name={bank.name} />
                            <span className="font-medium text-xs text-foreground truncate">
                              {bank.name}
                            </span>
                          </div>
                          <div className={cn(
                            "w-4 h-4 rounded-sm flex items-center justify-center border shrink-0",
                            isSelected ? "bg-foreground text-background border-foreground" : "border-border bg-background"
                          )}>
                            {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                          </div>
                        </button>
                      )
                    })}

                    {customBanks.map((customName) => {
                      const isSelected = selectedBanks.includes(customName)
                      return (
                        <button
                          type="button"
                          key={customName}
                          onClick={() => toggleBankSelection(customName)}
                          className={cn(
                            "p-2.5 border rounded-xl cursor-pointer flex items-center justify-between gap-2 text-left",
                            isSelected ? "border-foreground/80 bg-foreground/[0.07] dark:bg-white/[0.07]" : "border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02]"
                          )}
                        >
                          <span className="font-medium text-xs text-foreground truncate">
                            {customName}
                          </span>
                          <div className={cn(
                            "w-4 h-4 rounded-sm flex items-center justify-center border shrink-0",
                            isSelected ? "bg-foreground text-background border-foreground" : "border-border bg-background"
                          )}>
                            {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}

                <div className="flex items-center gap-2 text-[11px] text-muted-foreground pt-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  <span>{tr("Zero bank passwords required. Alerts with security codes or marketing are dropped on your phone.")}</span>
                </div>
              </div>

              <AdvancedSection hint={tr("Add unlisted bank")}>
                <div className="p-3.5 surface-instrument rounded-xl space-y-2.5">
                  <div>
                    <span className="text-xs font-semibold text-foreground block">{tr("Add Unlisted Bank App")}</span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{tr("Don't see your bank above? Add its name or Android package ID manually.")}</p>
                  </div>
                  <form onSubmit={handleAddCustomBank} className="flex gap-2">
                    <Input
                      placeholder={tr("Bank name or package ID")}
                      value={customBankInput}
                      onChange={(e) => setCustomBankInput(e.target.value)}
                      className="rounded-lg text-xs h-10 bg-background/80 border-border dark:border-white/[0.1]"
                    />
                    <Button
                      type="submit"
                      className="rounded-lg text-xs font-semibold h-10 px-4 bg-foreground text-background hover:bg-foreground/90 shrink-0 cursor-pointer"
                    >{tr("Add")}</Button>
                  </form>
                </div>
              </AdvancedSection>
            </div>
          )}

          {activePlatform === "ios" && (
            <div className="space-y-4">
              <div className="p-4 surface-instrument rounded-xl space-y-4">
                <div className="flex items-center justify-between border-b border-border dark:border-white/[0.08] pb-3">
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Apple className="h-4 w-4 text-foreground" />{tr(" Apple Pay Auto-Capture")}</span>
                    <p className="text-[11px] text-muted-foreground">{tr("Log every Apple Pay purchase automatically using iPhone Shortcuts.")}</p>
                  </div>
                  <span className="inline-flex items-center justify-center h-6 px-2.5 rounded-full border text-[10px] font-medium text-emerald-500 bg-emerald-500/10 border-emerald-500/30">{tr("Ready")}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Button
                    type="button"
                    onClick={() => {
                      if (typeof window !== "undefined") {
                        window.location.href = "shortcuts://"
                      }
                    }}
                    className="w-full rounded-lg text-xs font-semibold h-10 bg-foreground text-background hover:bg-foreground/90 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Apple className="h-4 w-4" />
                    <span>{tr("Open Shortcuts App")}</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={async () => {
                      if (!user?.id) return
                      const toastId = toast.loading(tr("Sending test transaction..."))
                      try {
                        const res = await fetch("/api/transactions/device-push", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            userId: user.id,
                            amount: -3.80,
                            merchant: "Apple Pay Test",
                            bank_app: "Apple Wallet",
                            source: "apple-shortcuts-test",
                            raw_text: "Payment of €3.80 at Apple Pay Test",
                            date: new Date().toISOString()
                          })
                        })
                        const data = await res.json()
                        toast.dismiss(toastId)
                        if (res.ok && data.success) {
                          toast.success(tr("Test transaction added (-€3.80)"))
                        } else {
                          toast.error(data.error || tr("Test failed"))
                        }
                      } catch (err: any) {
                        toast.dismiss(toastId)
                        toast.error(tr(err.message) || tr("Failed to send test"))
                      }
                    }}
                    className="w-full rounded-lg text-xs font-medium h-10 bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.1] hover:bg-foreground/[0.07] dark:hover:bg-white/[0.07] text-foreground cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    <span>{tr("Send Test Purchase")}</span>
                  </Button>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">{tr("Your Personal Sync Link")}</Label>
                  <div className="surface-well border border-border dark:border-white/[0.08] rounded-lg px-3 py-2 font-mono text-[11px] flex items-center justify-between gap-2 text-foreground">
                    <span className="truncate">{productionEndpoint}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyUrl(productionEndpoint, "Sync link")}
                      className="hover:text-emerald-500 shrink-0 p-1.5 rounded-md hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] cursor-pointer"
                      title={tr("Copy link")}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-border dark:border-white/[0.08] text-[11px] text-muted-foreground leading-relaxed">
                  <p className="text-xs font-semibold text-foreground">{tr("1-Minute Setup:")}</p>
                  <ol className="list-decimal list-inside space-y-1">
                    <li>{tr("Open ")}<strong className="text-foreground">{tr("Shortcuts")}</strong> &rarr; <strong className="text-foreground">{tr("Automation")}</strong>{tr(" → tap ")}<strong className="text-foreground">+</strong>.</li>
                    <li>{tr("Pick ")}<strong className="text-foreground">{tr("Transaction")}</strong>{tr(" (Apple Pay) → ")}<strong className="text-foreground">{tr("Run Immediately")}</strong>.</li>
                    <li>{tr("Add ")}<strong className="text-foreground">{tr("Get Contents of URL")}</strong>{tr(" → Method: ")}<strong className="text-foreground">{tr("POST")}</strong>{tr(" → paste your link above → Body: ")}<strong className="text-foreground">{tr("Shortcut Input")}</strong>.</li>
                  </ol>
                </div>
              </div>
            </div>
          )}

          {activePlatform === "macrodroid" && isSuperUser && (
            <div className="space-y-4">
              <div className="p-4 surface-instrument rounded-xl space-y-3">
                <div className="flex items-center justify-between border-b border-border dark:border-white/[0.08] pb-2.5">
                  <div>
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5" />{tr(" MacroDroid / Tasker Webhook")}</span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{tr("Custom webhook for external Android automation apps.")}</p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">{tr("Webhook URL")}</Label>
                  <div className="surface-well border border-border dark:border-white/[0.08] rounded-lg px-3 py-2 font-mono text-[11px] flex items-center justify-between gap-2 text-foreground">
                    <span className="truncate">{legacyMacrodroidEndpoint}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyUrl(legacyMacrodroidEndpoint, "Webhook URL")}
                      className="hover:text-emerald-500 shrink-0 p-1.5 rounded-md hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] cursor-pointer"
                      title={tr("Copy URL")}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1 pt-2 border-t border-border dark:border-white/[0.08] text-[11px] text-muted-foreground">
                  <p className="text-xs font-semibold text-foreground">{tr("Parameters:")}</p>
                  <ul className="list-disc list-inside space-y-1 font-mono text-[11px]">
                    <li>{tr("Method: ")}<span className="text-foreground">{tr("POST (application/json)")}</span></li>
                    <li>{tr("Body: ")}<span className="text-foreground">{tr("{\"raw_text\": \"[not_title] - [not_text]\"}")}</span></li>
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
})
