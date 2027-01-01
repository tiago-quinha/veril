"use client"

import { syncDeviceContext } from "@/lib/device-context"
import React, { useState, useEffect, useMemo } from "react"
import { NATIVE_BANK_SYNC } from "@/lib/native-app"
import { motion, AnimatePresence } from "framer-motion"
import {
  CalendarDays,
  CalendarRange,
  RotateCw,
  Clock,
  Check,
  Smartphone,
  Copy,
  Apple,
  Search,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  BellRing,
  Wallet,
} from "lucide-react"
import { VerilLogo } from "@/components/VerilLogo"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useSystem } from "@/lib/SystemContext"
import { askToNotify } from "@/lib/ask-to-notify"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { Capacitor, registerPlugin } from "@capacitor/core"
import { trackJourneyEvent } from "@/components/VercelAnalyticsTracker"
import { DEFAULT_CATEGORIES } from "@/lib/default-categories"
import { PRESET_BANK_APPS } from "@/lib/banking-apps-registry"

const DEFAULT_HABIT_RULES = [
  { category: "Food", keywords: ["Supermarket", "Grocery", "Market", "Restaurant", "Cafe", "Coffee"] },
  { category: "Transport", keywords: ["Transit", "Metro", "Train", "Bus", "Taxi", "Rideshare"] },
  { category: "Gas", keywords: ["Gas", "Fuel", "Petrol", "Station"] },
  { category: "Housing", keywords: ["Electric", "Water", "Utility", "Internet", "Telecom"] },
  { category: "Entertainment", keywords: ["Subscription", "Streaming", "Media"] },
]

function BankIconBadge({ domain, name, isApple }: { domain?: string; name: string; isApple?: boolean }) {
  const [hasError, setHasError] = useState(false)
  if (isApple) {
    return (
      <div className="h-8 w-8 rounded-lg bg-secondary/50 border border-border shrink-0 flex items-center justify-center p-1 text-foreground">
        <Apple className="h-4 w-4" />
      </div>
    )
  }
  if (domain && domain !== "app" && !hasError) {
    return (
      <div className="h-8 w-8 rounded-lg bg-secondary/40 border border-border shrink-0 flex items-center justify-center p-1 overflow-hidden">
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
    <div className="h-8 w-8 rounded-lg bg-secondary/50 border border-border shrink-0 flex items-center justify-center font-mono text-[10px] font-bold uppercase text-foreground">
      {name.slice(0, 2).toUpperCase()}
    </div>
  )
}

export function OnboardingView() {
  const { user, currencySymbol, refreshProfile } = useSystem()
  const [step, setStep] = useState<1 | 2>(1)

  // Step 1: Start Fresh From Today (Current Balance + Payday Cadence)
  const [currentBalance, setCurrentBalance] = useState("")
  const [paycheckFrequency, setPaycheckFrequency] = useState<"monthly" | "biweekly" | "weekly" | "calendar">("monthly")
  const [targetSpend, setTargetSpend] = useState("")
  const [salaryKeyword, setSalaryKeyword] = useState("")

  // Step 2: Going-Forward Auto-Capture (Consent-First Android Notifications / iOS Apple Pay / Manual)
  const [deviceOs, setDeviceOs] = useState<"ios" | "android">("android")
  const [selectedBankApps, setSelectedBankApps] = useState<string[]>([])
  const [installedApps, setInstalledApps] = useState<{ name: string; packageName: string; isFinance: boolean }[]>([])
  const [isLoadingNativeApps, setIsLoadingNativeApps] = useState(false)
  const [notifGranted, setNotifGranted] = useState(false)
  useEffect(() => { if (notifGranted) askToNotify() }, [notifGranted])
  const [searchQuery, setSearchQuery] = useState("")
  const [copiedWebhook, setCopiedWebhook] = useState(false)
  const [isFinishing, setIsFinishing] = useState(false)
  const [categories, setCategories] = useState<any[]>([])

  useEffect(() => {
    if (typeof window !== "undefined") {
      const ua = navigator.userAgent || ""
      if (/iPhone|iPad|iPod|Macintosh/i.test(ua)) {
        setDeviceOs("ios")
      } else {
        setDeviceOs("android")
      }
    }
    supabase.from("categories").select("*").then(({ data }) => {
      if (data) setCategories(data)
    })
  }, [])

  // Passive scan of installed apps on Android — NEVER auto-jumps to Android system settings!
  useEffect(() => {
    if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
      const BankSync = registerPlugin<any>(NATIVE_BANK_SYNC)
      if (!BankSync) return
      setIsLoadingNativeApps(true)

      BankSync.isNotificationAccessGranted()
        .then((res: any) => setNotifGranted(Boolean(res?.granted)))
        .catch(() => {})

      // Auto-recheck permission when user returns from Android Notification Access settings
      const recheckPermission = () => {
        if (document.visibilityState === "visible") {
          BankSync.isNotificationAccessGranted()
            .then((res: any) => {
              if (res?.granted) {
                setNotifGranted(true)
              }
            })
            .catch(() => {})
        }
      }
      document.addEventListener("visibilitychange", recheckPermission)
      window.addEventListener("focus", recheckPermission)

      BankSync.getInstalledApps()
        .then((res: any) => {
          if (res?.apps && Array.isArray(res.apps)) {
            const sorted = [...res.apps].sort((a: any, b: any) => {
              if (a.isFinance && !b.isFinance) return -1
              if (!a.isFinance && b.isFinance) return 1
              return a.name.localeCompare(b.name)
            })
            setInstalledApps(sorted)
            // Smart zero-friction default: pre-select detected installed finance apps
            const autoSelected = sorted
              .filter((app: any) => app.isFinance)
              .slice(0, 6)
              .map((app: any) => app.packageName)
            if (autoSelected.length > 0) {
              setSelectedBankApps((prev) => (prev.length > 0 ? prev : autoSelected))
            }
          }
        })
        .catch(() => {})
        .finally(() => setIsLoadingNativeApps(false))

      BankSync.getSelectedBankPackages()
        .then((res: any) => {
          if (res?.packages && Array.isArray(res.packages) && res.packages.length > 0) {
            setSelectedBankApps(res.packages)
          }
        })
        .catch(() => {})

      return () => {
        document.removeEventListener("visibilitychange", recheckPermission)
        window.removeEventListener("focus", recheckPermission)
      }
    }
  }, [])

  const displayBanks = useMemo(() => {
    if (installedApps.length > 0) {
      const financeOnly = installedApps.filter((app) => app.isFinance)
      let list = financeOnly.length > 0 ? financeOnly : installedApps
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        list = installedApps.filter(
          (app) => app.name.toLowerCase().includes(q) || app.packageName.toLowerCase().includes(q)
        )
      }
      return list.slice(0, 24).map((app) => {
        const matchingPreset = PRESET_BANK_APPS.find(
          (p) => p.package === app.packageName || p.name.toLowerCase() === app.name.toLowerCase()
        )
        return {
          id: app.packageName,
          name: app.name,
          package: app.packageName,
          type: app.isFinance ? "Detected Bank" : "Device App",
          domain: matchingPreset?.domain || "app",
        }
      })
    }

    let list = [...PRESET_BANK_APPS]
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter((app) => app.name.toLowerCase().includes(q) || app.package.toLowerCase().includes(q))
    }
    return list.slice(0, 12).map((b) => ({
      id: b.id,
      name: b.name,
      package: b.package,
      type: b.region,
      domain: b.domain,
    }))
  }, [installedApps, searchQuery])

  const getUserId = async () => {
    if (user?.id) return user.id
    const { data: { user: authUser } } = await supabase.auth.getUser()
    return authUser?.id
  }

  const toggleBankSelection = (id: string, pkg?: string) => {
    const target = pkg || id
    const isSelected = selectedBankApps.includes(id) || (pkg ? selectedBankApps.includes(pkg) : false)
    const next = isSelected
      ? selectedBankApps.filter((item) => item !== id && (!pkg || item !== pkg))
      : [...selectedBankApps, target]
    setSelectedBankApps(next)
    if (typeof window !== "undefined") {
      localStorage.setItem(`veril_monitored_banks_${user?.id || "default"}`, JSON.stringify(next))
    }
    if (Capacitor.isNativePlatform()) {
      const BankSync = registerPlugin<any>(NATIVE_BANK_SYNC)
      BankSync?.setSelectedBankPackages({ packages: next }).catch(() => {})
    }
  }

  const handleCompleteStep1 = (e: React.FormEvent) => {
    e.preventDefault()
    const parsedBal = parseFloat(currentBalance.replace(",", "."))
    if (isNaN(parsedBal)) {
      toast.error("Enter your current account balance to calibrate today's curve.")
      return
    }

    setStep(2)

    // Persist profile, initial balance snapshot for TODAY, and default rules in background
    getUserId().then(async (targetId) => {
      if (!targetId) return
      const isCal = paycheckFrequency === "calendar"
      const parsedSpend = parseFloat(targetSpend.replace(",", "."))
      await supabase
        .from("profiles")
        .update({
          paycheck_keyword: isCal ? "MONTHLY" : salaryKeyword.trim() || "SALARY",
          paycheck_frequency: paycheckFrequency,
          ...(parsedSpend > 0 ? { target_monthly_spend: parsedSpend } : {}),
          ai_yap_level: "standard",
        })
        .eq("id", targetId)

      // Seed today's real starting balance snapshot so the Dashboard chart renders live immediately
      const todayIso = new Date().toISOString().split("T")[0]
      await supabase.from("account_balance").insert({
        user_id: targetId,
        amount: parsedBal,
        date: todayIso,
      })

      // New accounts start with categories, otherwise nothing can be categorised
      let { data: cats } = await supabase.from("categories").select("id, name").eq("user_id", targetId)
      if (!cats?.length) {
        const seeded = await supabase
          .from("categories")
          .insert(DEFAULT_CATEGORIES.map((c) => ({ ...c, user_id: targetId })))
          .select("id, name")
        cats = seeded.data
      }

      // Starter merchant rules so incoming transactions auto-categorize
      if (cats?.length) {
        const rules = DEFAULT_HABIT_RULES.flatMap((preset) => {
          const match = cats!.find((c) => c.name.toLowerCase().includes(preset.category.toLowerCase())) || cats![0]
          return preset.keywords.map((keyword) => ({ keyword, category_id: match.id, user_id: targetId }))
        })
        // Awaited: supabase-js sends nothing until the query is awaited
        await supabase.from("merchant_rules").upsert(rules, { onConflict: "user_id,keyword", ignoreDuplicates: true })
      }
      refreshProfile().catch(() => {})
    })
  }

  const handleEnableAndroidCapture = async () => {
    if (!Capacitor.isNativePlatform()) {
      toast.info("Auto-capture runs natively on the Android app.")
      return
    }
    const BankSync = registerPlugin<any>(NATIVE_BANK_SYNC)
    const targetId = await getUserId()
    try {
      await BankSync?.setSelectedBankPackages({ packages: selectedBankApps, userId: targetId })
      if (targetId) await syncDeviceContext(targetId)
      const perm = await BankSync?.isNotificationAccessGranted()
      if (!perm?.granted) {
        toast.info("Enable notification access for Veril, then return here.")
        await BankSync?.openNotificationAccessSettings()
      } else {
        setNotifGranted(true)
        toast.success("Auto-capture active! New bank alerts will log automatically.")
      }
    } catch {
      toast.error("Could not open Android notification settings.")
    }
  }

  const handleFinishOnboarding = async () => {
    setIsFinishing(true)
    const targetId = await getUserId()
    if (targetId) {
      if (Capacitor.isNativePlatform() && selectedBankApps.length > 0) {
        const BankSync = registerPlugin<any>(NATIVE_BANK_SYNC)
        BankSync?.setSelectedBankPackages({ packages: selectedBankApps, userId: targetId }).catch(() => {})
        syncDeviceContext(targetId).catch(() => {})
      }
      await supabase
        .from("profiles")
        .update({
          onboarding_completed: true,
        })
        .eq("id", targetId)
      trackJourneyEvent("onboarding_completed", {
        banks_selected: selectedBankApps.length,
      })
    }
    window.location.href = "/"
  }

  const baseUrl =
    typeof window !== "undefined" ? window.location.origin : "https://getveril.com"
  const [syncToken, setSyncToken] = useState("")
  useEffect(() => {
    if (!user?.id) return
    fetch("/api/user/sync-token")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setSyncToken(data?.token || ""))
      .catch(() => {})
  }, [user?.id])
  const webhookUrl = `${baseUrl}/api/transactions/device-push?userId=${user?.id || ""}&secret=${encodeURIComponent(syncToken)}`

  const handleCopyWebhook = async () => {
    if (!syncToken) {
      toast.error("Your private link is not ready yet. Try again in a moment.")
      return
    }
    try {
      await navigator.clipboard.writeText(webhookUrl)
      setCopiedWebhook(true)
      toast.success("Private Veril sync link copied")
      setTimeout(() => setCopiedWebhook(false), 2000)
    } catch {
      toast.error("Could not copy link")
    }
  }

  return (
    <div className="h-dvh max-h-dvh overflow-hidden flex flex-col justify-start p-4 sm:p-5 max-w-lg mx-auto select-none">
      {/* Top Bar */}
      <header className="w-full shrink-0 space-y-3 pt-1">
        <div className="flex items-center justify-between">
          {step === 2 ? (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
              <div className="h-3.5 w-px bg-border/60" />
              <div className="flex items-center gap-1.5">
                <VerilLogo size={18} variant="blade" />
                <span className="font-black text-xs tracking-wider uppercase text-foreground">VERIL</span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <VerilLogo size={20} variant="blade" />
              <span className="font-black text-xs tracking-wider uppercase text-foreground">VERIL</span>
            </div>
          )}

          <div className="text-[11px] font-mono font-medium text-muted-foreground uppercase tracking-wider">
            Step {step} / 2
          </div>
        </div>

        {/* 2-Step Progress Bar */}
        <div className="grid grid-cols-2 gap-1.5">
          {[1, 2].map((s) => (
            <div key={s} className="h-1 rounded-full bg-secondary/80 overflow-hidden">
              <div
                className={cn(
                  "h-full w-full transition-all duration-300",
                  step >= s ? "bg-foreground" : "bg-transparent"
                )}
              />
            </div>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full flex-1 flex flex-col justify-between min-h-0 py-3">
        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.form
              key="step1"
              onSubmit={handleCompleteStep1}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="h-full w-full flex flex-col justify-between min-h-0 gap-4"
            >
              <div className="space-y-5 overflow-y-auto pr-0.5">
                <div className="space-y-1.5 pt-1">
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-foreground/70" />
                    <span>Start fresh from today · Zero bank passwords</span>
                  </div>
                  <h1 className="text-[clamp(1.6rem,6.5vw,2.15rem)] font-extrabold tracking-tighter uppercase text-foreground leading-[1.05]">
                    Know what you can spend today.
                  </h1>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    One clear daily number across all your accounts. Enter your current balance and payday schedule to calibrate in 30 seconds.
                  </p>
                </div>

                {/* Primary Input: Current Account Balance */}
                <div className="space-y-2">
                  <Label htmlFor="current-balance" className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                    Current Account Balance
                  </Label>
                  <div className="relative flex items-center">
                    <span className="absolute left-4 font-mono text-xl font-bold text-muted-foreground pointer-events-none">
                      {currencySymbol}
                    </span>
                    <Input
                      id="current-balance"
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      autoFocus
                      required
                      placeholder="1450.00"
                      value={currentBalance}
                      onChange={(e) => setCurrentBalance(e.target.value)}
                      className="h-14 pl-10 pr-4 text-2xl font-mono font-bold tracking-tight rounded-[10px] surface-instrument border-border/80 focus-visible:ring-foreground/30 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </div>
                </div>

                {/* Payday Cadence */}
                <div className="space-y-2">
                  <Label className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                    Paycheck Cycle
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: "monthly" as const, label: "Monthly", sub: "Payday to payday", icon: CalendarDays },
                      { id: "biweekly" as const, label: "Bi-Weekly", sub: "Every 14 days", icon: RotateCw },
                      { id: "weekly" as const, label: "Weekly", sub: "Every 7 days", icon: Clock },
                      { id: "calendar" as const, label: "Calendar", sub: "1st to 30th", icon: CalendarRange },
                    ].map((opt) => {
                      const active = paycheckFrequency === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPaycheckFrequency(opt.id)}
                          className={cn(
                            "p-3 rounded-[10px] border text-left transition-all cursor-pointer flex items-center gap-2.5 active:scale-[0.99]",
                            active
                              ? "surface-elevated border-foreground/70 text-foreground"
                              : "surface-instrument border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                          )}
                        >
                          <opt.icon className="h-4 w-4 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold leading-tight">{opt.label}</div>
                            <div className="text-[10px] opacity-70 truncate">{opt.sub}</div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Salary keyword: new cycles start on the transaction that contains it */}
                {paycheckFrequency !== "calendar" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="salary-keyword" className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                      Salary Keyword
                    </Label>
                    <Input
                      id="salary-keyword"
                      required
                      maxLength={40}
                      placeholder="e.g. ORDENADO or your employer's name"
                      value={salaryKeyword}
                      onChange={(e) => setSalaryKeyword(e.target.value)}
                      className="h-11 px-3.5 text-sm font-mono font-semibold rounded-[10px] surface-instrument border-border/70"
                    />
                    <p className="text-[10px] text-muted-foreground/70 leading-relaxed">
                      A word from the description of your salary in the bank. Each time it shows up, a new cycle starts.
                    </p>
                  </div>
                )}

                {/* Optional Monthly Spend Target */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="target-spend" className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                      Monthly Spend Target
                    </Label>
                    <span className="text-[9px] font-mono uppercase text-muted-foreground/60">Optional</span>
                  </div>
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 font-mono text-sm font-bold text-muted-foreground pointer-events-none">
                      {currencySymbol}
                    </span>
                    <Input
                      id="target-spend"
                      type="number"
                      step="10"
                      inputMode="decimal"
                      placeholder="1200"
                      value={targetSpend}
                      onChange={(e) => setTargetSpend(e.target.value)}
                      className="h-11 pl-8 pr-4 text-sm font-mono font-semibold rounded-[10px] surface-instrument border-border/70 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 shrink-0">
                <Button
                  type="submit"
                  className="w-full h-12 rounded-xl bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase font-bold tracking-wider cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </motion.form>
          )}

          {step === 2 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="h-full w-full flex flex-col justify-between min-h-0 gap-3"
            >
              <div className="flex-1 flex flex-col min-h-0 space-y-3">
                <div className="space-y-1 shrink-0 pt-1">
                  <h1 className="text-[clamp(1.45rem,6vw,1.95rem)] font-extrabold tracking-tighter uppercase text-foreground leading-[1.08]">
                    Auto-track new spending.
                  </h1>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Optional — capture future card payments automatically with zero bank logins, or skip and log manually anytime.
                  </p>
                </div>

                {/* OS Selector */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[10px] surface-well shrink-0">
                  <button
                    type="button"
                    onClick={() => setDeviceOs("android")}
                    className={cn(
                      "h-9 rounded-lg text-[11px] font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                      deviceOs === "android"
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>Android Auto</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceOs("ios")}
                    className={cn(
                      "h-9 rounded-lg text-[11px] font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                      deviceOs === "ios"
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Apple className="h-3.5 w-3.5" />
                    <span>Apple Pay</span>
                  </button>
                </div>

                {deviceOs === "android" ? (
                  <div className="flex-1 flex flex-col min-h-0 space-y-2.5">
                    <div className="relative shrink-0">
                      <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search your bank apps (Revolut, MB WAY, Santander...)"
                        className="h-9 pl-8 text-xs rounded-lg bg-card/70 border-border/70"
                      />
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 min-h-0">
                      {isLoadingNativeApps ? (
                        <div className="p-4 text-center text-xs font-mono text-muted-foreground">
                          Scanning installed banking apps...
                        </div>
                      ) : (
                        displayBanks.map((bank) => {
                          const isSelected =
                            selectedBankApps.includes(bank.id) || selectedBankApps.includes(bank.package)
                          return (
                            <button
                              key={bank.id}
                              type="button"
                              onClick={() => toggleBankSelection(bank.id, bank.package)}
                              className={cn(
                                "w-full p-2.5 rounded-xl border flex items-center justify-between gap-2.5 transition-all cursor-pointer text-left",
                                isSelected
                                  ? "bg-foreground/10 border-foreground/70 text-foreground"
                                  : "bg-card/40 border-border/60 text-muted-foreground hover:border-border"
                              )}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <BankIconBadge domain={bank.domain} name={bank.name} />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-foreground truncate">{bank.name}</div>
                                  <div className="text-[10px] font-mono opacity-65 truncate">{bank.type}</div>
                                </div>
                              </div>
                              <div
                                className={cn(
                                  "h-5 w-5 rounded-full border flex items-center justify-center shrink-0 transition-colors",
                                  isSelected
                                    ? "bg-foreground border-foreground text-background"
                                    : "border-border"
                                )}
                              >
                                {isSelected && <Check className="h-3 w-3" />}
                              </div>
                            </button>
                          )
                        })
                      )}
                    </div>

                    {Capacitor.isNativePlatform() && (
                      <div className="p-2.5 rounded-xl bg-foreground/[0.04] border border-border/70 flex items-start gap-2 shrink-0">
                        <BellRing className="h-3.5 w-3.5 text-foreground/80 mt-0.5 shrink-0" />
                        <p className="text-[10.5px] text-muted-foreground leading-snug">
                          {notifGranted ? (
                            <span className="text-emerald-500 font-semibold">
                              Auto-capture is active. New bank notifications will log automatically.
                            </span>
                          ) : (
                            <>
                              Tap <strong className="text-foreground">Enable Auto-Capture</strong> below, toggle <strong className="text-foreground">Veril</strong> ON, then come right back. Veril only reads alerts from the banking apps you select and sends purchase alerts to your account. No bank passwords.
                            </>
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto space-y-3 pr-0.5">
                    <div className="p-3.5 rounded-xl bg-card/60 border border-border/70 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                        <Wallet className="h-4 w-4" />
                        <span>30-Second Apple Pay Setup (Once Forever)</span>
                      </div>
                      <ol className="space-y-2 text-[11px] text-muted-foreground leading-relaxed list-decimal list-inside">
                        <li>
                          Tap <strong className="text-foreground">Copy Sync Link</strong> below.
                        </li>
                        <li>
                          Open <strong className="text-foreground">Shortcuts → Automation → + → Transaction</strong> and pick <strong className="text-foreground">Run Immediately</strong>.
                        </li>
                        <li>
                          Add <strong className="text-foreground">Get Contents of URL</strong> (POST → paste link → Body: Shortcut Input). Every tap-to-pay logs instantly with exact store &amp; amount.
                        </li>
                      </ol>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleCopyWebhook}
                          className="h-9 rounded-lg text-[10px] font-mono uppercase font-bold cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          {copiedWebhook ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                          <span>{copiedWebhook ? "Copied" : "Copy Sync Link"}</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            window.location.href = "shortcuts://"
                          }}
                          className="h-9 rounded-lg text-[10px] font-mono uppercase font-bold cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <Apple className="h-3.5 w-3.5" />
                          <span>Open Shortcuts</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Pinned Bottom CTA — Guided Primary Action + Clear Skip, ZERO Paywall */}
              <div className="space-y-2 pt-1 shrink-0">
                {deviceOs === "android" && Capacitor.isNativePlatform() && !notifGranted ? (
                  <>
                    <Button
                      type="button"
                      onClick={handleEnableAndroidCapture}
                      className="w-full h-12 rounded-xl bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase font-bold tracking-wider cursor-pointer flex items-center justify-center gap-2"
                    >
                      <BellRing className="h-4 w-4" />
                      <span>Enable Auto-Capture ({selectedBankApps.length})</span>
                    </Button>
                    <button
                      type="button"
                      disabled={isFinishing}
                      onClick={handleFinishOnboarding}
                      className="w-full py-1.5 text-center text-[11px] font-mono uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    >
                      {isFinishing ? "Calibrating..." : "Skip for now — launch dashboard →"}
                    </button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      disabled={isFinishing}
                      onClick={handleFinishOnboarding}
                      className="w-full h-12 rounded-xl bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase font-bold tracking-wider cursor-pointer flex items-center justify-center gap-2"
                    >
                      <span>{isFinishing ? "Calibrating..." : "Launch My Dashboard"}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                    <p className="text-center text-[10px] font-mono text-muted-foreground/70">
                      Past bank statements are 100% optional — import anytime in Ledger → Ingest.
                    </p>
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  )
}
