"use client"

import { DecimalField } from "@/components/ui/input"
import React, { useState, useMemo, useEffect } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import { 
  CreditCard, 
  AlertTriangle, 
  Clock, 
  Plus, 
  Search, 
  RotateCcw, 
  X, 
  Radio,
  RefreshCw
} from "lucide-react"
import { cn } from "@/lib/utils"
import { supabase } from "@/lib/supabase"
import { useSystem } from "@/lib/SystemContext"
import { detectRecurringCadence, DetectedSubscription } from "@/lib/cadence-detector"
import { Tilt } from "@/components/unlumen-ui/tilt"
import { ClippedCircle } from "@/components/unlumen-ui/clipped-circle"
import { PrivacyValue } from "@/components/ui/privacy-value"
import { MerchantTile } from "@/components/ui/merchant-tile"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { HorizontalPillBar } from "@/components/ui/horizontal-pill-bar"
import { toast } from "sonner"
import { t as tr, dec, getLocale } from "@/lib/i18n"

interface RadarPageViewProps {
  expenses: any[]
  categories: any[]
}

interface DueDateInfo {
  text: string
  daysUntilDue: number
  isDueToday: boolean
  isDueTomorrow: boolean
  isDueSoon: boolean
  isOverdue: boolean
  formattedDate: string
}

function getDueDateInfo(nextExpectedDateStr: string): DueDateInfo {
  if (!nextExpectedDateStr) {
    return {
      text: "DATE UNKNOWN",
      daysUntilDue: 999,
      isDueToday: false,
      isDueTomorrow: false,
      isDueSoon: false,
      isOverdue: false,
      formattedDate: ""
    }
  }

  const nextDate = new Date(nextExpectedDateStr)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const targetDay = new Date(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate())
  const diffDays = Math.round((targetDay.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  const formattedDate = nextDate.toLocaleDateString(getLocale(), { day: "numeric", month: "short", year: "numeric" })

  if (diffDays === 0) {
    return { text: tr("DUE TODAY"), daysUntilDue: 0, isDueToday: true, isDueTomorrow: false, isDueSoon: true, isOverdue: false, formattedDate }
  }
  if (diffDays === 1) {
    return { text: tr("DUE TOMORROW"), daysUntilDue: 1, isDueToday: false, isDueTomorrow: true, isDueSoon: true, isOverdue: false, formattedDate }
  }
  if (diffDays > 1 && diffDays <= 7) {
    return { text: tr("DUE IN {0} DAYS", { "0": diffDays }), daysUntilDue: diffDays, isDueToday: false, isDueTomorrow: false, isDueSoon: true, isOverdue: false, formattedDate }
  }
  if (diffDays < 0 && diffDays >= -10) {
    return { text: tr("DUE {0}D AGO", { "0": Math.abs(diffDays) }), daysUntilDue: diffDays, isDueToday: false, isDueTomorrow: false, isDueSoon: false, isOverdue: true, formattedDate }
  }
  return { text: `${tr("NEXT: ")}${formattedDate}`, daysUntilDue: diffDays, isDueToday: false, isDueTomorrow: false, isDueSoon: false, isOverdue: false, formattedDate }
}

export function RadarPageView({ expenses, categories }: RadarPageViewProps) {
  const { currencySymbol, profile, user } = useSystem()

  const [filterCadence, setFilterCadence] = useState<"all" | "monthly" | "annual">("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [dismissedMerchants, setDismissedMerchants] = useState<string[]>([])
  const [cadenceOverrides, setCadenceOverrides] = useState<Record<string, "monthly" | "annual">>({})
  const [pinnedSubscriptions, setPinnedSubscriptions] = useState<any[]>([])
  const [mounted, setMounted] = useState(false)
  const [selectedSubForDetails, setSelectedSubForDetails] = useState<DetectedSubscription | null>(null)
  
  // Pin Recurring Drawer state
  const [isPinDrawerOpen, setIsPinDrawerOpen] = useState(false)
  const [pinSearch, setPinSearch] = useState("")
  const [customMerchant, setCustomMerchant] = useState("")
  const [customAmount, setCustomAmount] = useState("")
  const [customCadence, setCustomCadence] = useState<"monthly" | "annual">("monthly")

  useEffect(() => {
    setMounted(true)
  }, [])

  // Helper to persist radar preferences to Supabase profile in the background
  const syncRadarPreferencesToBackend = async (
    dismissed: string[],
    overrides: Record<string, "monthly" | "annual">,
    pinned: any[]
  ) => {
    if (!user?.id) return
    try {
      await supabase
        .from("profiles")
        .update({
          subscription_radar_preferences: {
            dismissed,
            overrides,
            pinned
          }
        })
        .eq("id", user.id)
    } catch (err) {
      console.error("Background sync of radar preferences failed:", err)
    }
  }

  // Load preferences from profile and localStorage
  useEffect(() => {
    try {
      const profileRadar = profile?.subscription_radar_preferences
      const storedDismissed = localStorage.getItem("veril_dismissed_subscriptions")
      const storedOverrides = localStorage.getItem("veril_subscription_cadence_overrides")
      const storedPinned = localStorage.getItem("veril_pinned_subscriptions")

      const parsedDismissed: string[] = profileRadar?.dismissed || (storedDismissed ? JSON.parse(storedDismissed) : [])
      const parsedOverrides: Record<string, "monthly" | "annual"> = profileRadar?.overrides || (storedOverrides ? JSON.parse(storedOverrides) : {})
      const parsedPinned: any[] = profileRadar?.pinned || (storedPinned ? JSON.parse(storedPinned) : [])

      setDismissedMerchants(parsedDismissed)
      setCadenceOverrides(parsedOverrides)
      setPinnedSubscriptions(parsedPinned)

      // Sync local storage cache
      if (profileRadar?.dismissed) {
        localStorage.setItem("veril_dismissed_subscriptions", JSON.stringify(parsedDismissed))
      }
      if (profileRadar?.overrides) {
        localStorage.setItem("veril_subscription_cadence_overrides", JSON.stringify(parsedOverrides))
      }
      if (profileRadar?.pinned) {
        localStorage.setItem("veril_pinned_subscriptions", JSON.stringify(parsedPinned))
      }
    } catch (e) {}
  }, [profile?.subscription_radar_preferences])

  // Set specific cadence handler
  const handleSetCadence = (merchantName: string, targetCadence: "monthly" | "annual", e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    const updated = {
      ...cadenceOverrides,
      [merchantName.toUpperCase()]: targetCadence
    }
    setCadenceOverrides(updated)
    try {
      localStorage.setItem("veril_subscription_cadence_overrides", JSON.stringify(updated))
      toast.success(tr("{toUpperCase} SET TO {toUpperCase1}", { toUpperCase: merchantName.toUpperCase(), toUpperCase1: targetCadence.toUpperCase() }))
    } catch (e) {}

    if (selectedSubForDetails && selectedSubForDetails.merchant.toUpperCase() === merchantName.toUpperCase()) {
      setSelectedSubForDetails(prev => prev ? { ...prev, cadence: targetCadence } : null)
    }
    syncRadarPreferencesToBackend(dismissedMerchants, updated, pinnedSubscriptions)
  }

  // Cadence toggle handler
  const handleToggleCadence = (merchantName: string, currentCadence: "monthly" | "annual", e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    const nextCadence: "monthly" | "annual" = currentCadence === "monthly" ? "annual" : "monthly"
    handleSetCadence(merchantName, nextCadence, e)
  }

  // Dismiss / Exclude handler
  const handleDismiss = (merchantName: string) => {
    const updated = Array.from(new Set([...dismissedMerchants, merchantName.toUpperCase()]))
    setDismissedMerchants(updated)
    try {
      localStorage.setItem("veril_dismissed_subscriptions", JSON.stringify(updated))
      window.dispatchEvent(new Event("veril_radar_updated"))
      toast.success(tr("{toUpperCase} EXCLUDED FROM RADAR", { toUpperCase: merchantName.toUpperCase() }))
    } catch (e) {}
    setSelectedSubForDetails(null)
    syncRadarPreferencesToBackend(updated, cadenceOverrides, pinnedSubscriptions)
  }

  // Restore dismissed items
  const handleResetDismissed = () => {
    setDismissedMerchants([])
    try {
      localStorage.removeItem("veril_dismissed_subscriptions")
      window.dispatchEvent(new Event("veril_radar_updated"))
      toast.success(tr("RESTORED ALL EXCLUDED SUBSCRIPTIONS"))
    } catch (e) {}
    syncRadarPreferencesToBackend([], cadenceOverrides, pinnedSubscriptions)
  }

  // Pin custom recurring bill handler
  const handleSavePinned = (merchant: string, amount: number, cadence: "monthly" | "annual") => {
    const norm = merchant.trim().toUpperCase()
    if (!norm || isNaN(amount) || amount <= 0) {
      toast.error(tr("PLEASE ENTER A VALID MERCHANT AND AMOUNT"))
      return
    }

    const updatedOverrides = { ...cadenceOverrides, [norm]: cadence }
    setCadenceOverrides(updatedOverrides)

    const updatedPinned = [...pinnedSubscriptions.filter(p => p.merchant !== norm), {
      merchant: norm,
      amount: -Math.abs(amount),
      cadence,
      date: new Date().toISOString().split("T")[0]
    }]
    setPinnedSubscriptions(updatedPinned)

    try {
      localStorage.setItem("veril_subscription_cadence_overrides", JSON.stringify(updatedOverrides))
      localStorage.setItem("veril_pinned_subscriptions", JSON.stringify(updatedPinned))
      toast.success(tr("PINNED {norm} AS {toUpperCase} SUBSCRIPTION", { norm: norm, toUpperCase: cadence.toUpperCase() }))
    } catch (e) {}

    setIsPinDrawerOpen(false)
    setCustomMerchant("")
    setCustomAmount("")
    syncRadarPreferencesToBackend(dismissedMerchants, updatedOverrides, updatedPinned)
  }

  // Combine real expenses with user pinned items
  const allSyntheticExpenses = useMemo(() => {
    const pinnedExpenseObjects = pinnedSubscriptions.map((p, idx) => ({
      id: `pinned-${idx}`,
      merchant: p.merchant,
      amount: p.amount,
      date: p.date,
      raw_text: p.merchant,
      is_income: false
    }))
    return [...(expenses || []), ...pinnedExpenseObjects]
  }, [expenses, pinnedSubscriptions])

  // Run Global Radar Detection Engine across entire statement history
  const radarData = useMemo(() => {
    return detectRecurringCadence(
      allSyntheticExpenses,
      undefined,
      undefined,
      dismissedMerchants,
      cadenceOverrides
    )
  }, [allSyntheticExpenses, dismissedMerchants, cadenceOverrides])

  // Filter subscriptions by search and cadence
  const filteredSubscriptions = useMemo(() => {
    return radarData.subscriptions.filter(s => {
      const matchesCadence = filterCadence === "all" || s.cadence === filterCadence
      const matchesSearch = !searchQuery.trim() || 
        s.merchant.toUpperCase().includes(searchQuery.trim().toUpperCase()) ||
        (s.categoryName && s.categoryName.toUpperCase().includes(searchQuery.trim().toUpperCase()))
      return matchesCadence && matchesSearch
    })
  }, [radarData.subscriptions, filterCadence, searchQuery])

  // Pre-Charge / Renewal Alerts (due in <= 7 days or overdue)
  const upcomingAlerts = useMemo(() => {
    return radarData.subscriptions
      .map(sub => ({
        sub,
        dueInfo: getDueDateInfo(sub.nextExpectedDate)
      }))
      .filter(item => item.dueInfo.isDueSoon || item.dueInfo.isOverdue)
      .sort((a, b) => a.dueInfo.daysUntilDue - b.dueInfo.daysUntilDue)
  }, [radarData.subscriptions])

  // Candidate transactions to pin from statement
  const pinCandidates = useMemo(() => {
    if (!pinSearch.trim()) return []
    const q = pinSearch.trim().toUpperCase()
    const rawOutflows = (expenses || []).filter(e => {
      const amt = parseFloat(e.amount)
      return !isNaN(amt) && amt < 0 && e.is_income !== true
    })

    const seen = new Set<string>()
    return rawOutflows.filter(e => {
      const name = (e.merchant || e.raw_text || "").toUpperCase()
      if (name.includes(q) && !seen.has(name)) {
        seen.add(name)
        return true
      }
      return false
    }).slice(0, 8)
  }, [expenses, pinSearch])

  const totalMonthly = radarData.totalMonthlyCommitment
  const totalAnnual = radarData.totalAnnualCommitment

  return (
    <div className="mx-auto max-w-[1500px] p-3.5 md:p-6 space-y-4 md:space-y-6 pb-36 md:pb-8 w-full">
      {/* 1. Header — right-aligned Restore/Pin action on mobile */}
      <header className="flex flex-row items-end justify-between gap-3 pb-3 md:pb-5 relative border-b border-border">
        <div className="space-y-1.5 min-w-0">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tighter uppercase leading-none break-words font-sans">{tr("Radar")}</h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsPinDrawerOpen(true)}
            className="hidden sm:flex h-9 px-3.5 bg-foreground text-background hover:bg-foreground/90 border border-foreground text-[10px] font-mono font-bold uppercase tracking-wider items-center gap-1.5 transition-colors cursor-pointer rounded-[8px] shadow-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{tr("PIN RECURRING BILL")}</span>
          </button>

          {dismissedMerchants.length > 0 && (
            <button
              type="button"
              onClick={handleResetDismissed}
              className="h-9 px-3 surface-instrument hover:border-foreground/25 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5 cursor-pointer rounded-[8px]"
              title={tr("Restore dismissed subscriptions")}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{tr("RESTORE (")}{dismissedMerchants.length})</span>
            </button>
          )}
        </div>
      </header>

      {/* 2. Compact 2-Up Executive Metric Summary Cards */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4">
        {/* Metric 1: Monthly Commitment */}
        <Tilt rotationFactor={6} className="p-4 md:p-5 space-y-1.5 relative group overflow-hidden glow-card">
          <ClippedCircle circleClassName="bg-foreground/5" circleSize={350} />
          <div className="space-y-1 z-10">
            <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground border-b border-dotted border-muted-foreground/30 w-fit block">{tr("MONTHLY RECURRING")}</span>
            <div className="z-10 flex items-baseline gap-1 pt-0.5">
              <PrivacyValue>
                <CurrencyFigure amount={totalMonthly} symbol={currencySymbol} size="lg" className="text-foreground" />
              </PrivacyValue>
              <span className="text-[10px] font-mono text-muted-foreground">{tr("/MO")}</span>
            </div>
          </div>
          <p className="text-[9px] sm:text-[10px] text-muted-foreground font-mono uppercase z-10 truncate">
            {radarData.subscriptions.length}{radarData.subscriptions.length !== 1 ? tr(" ACTIVE SERVICES") : tr(" ACTIVE SERVICE")}
          </p>
        </Tilt>

        {/* Metric 2: Annual Projected Cost */}
        <Tilt rotationFactor={6} className="p-4 md:p-5 space-y-1.5 relative group overflow-hidden glow-card">
          <ClippedCircle circleClassName="bg-foreground/5" circleSize={350} />
          <div className="space-y-1 z-10">
            <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground border-b border-dotted border-muted-foreground/30 w-fit block">{tr("ANNUAL PROJECTED")}</span>
            <div className="z-10 flex items-baseline gap-1 pt-0.5">
              <PrivacyValue>
                <CurrencyFigure amount={totalAnnual} symbol={currencySymbol} size="lg" className="text-foreground" />
              </PrivacyValue>
              <span className="text-[10px] font-mono text-muted-foreground">{tr("/YR")}</span>
            </div>
          </div>
          <p className="text-[9px] sm:text-[10px] text-muted-foreground font-mono uppercase z-10 truncate">{tr("12-MONTH OUTFLOW")}</p>
        </Tilt>
      </section>

      {/* 3. Silent Price Hike Alert Banner (if any) */}
      {radarData.priceIncreases.length > 0 && (
        <section className="p-4 sm:p-5 bg-amber-500/10 border border-amber-500/30 rounded-[12px] space-y-2.5">
          <div className="flex items-center gap-2 text-amber-500 text-xs font-bold uppercase tracking-wider font-mono">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{tr("SUBSCRIPTION PRICE INCREASE DETECTED")}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {radarData.priceIncreases.map((hike, idx) => (
              <div key={idx} className="p-3 bg-background/90 border border-border/80 rounded-[9px] text-xs space-y-1 shadow-xs">
                <div className="font-bold text-foreground uppercase truncate text-xs">{hike.merchant}</div>
                <div className="text-[11px] text-muted-foreground flex items-center justify-between font-mono">
                  <span>{tr("WAS ")}{currencySymbol}{dec(hike.previousAmount, 2)}</span>
                  <span className="text-amber-500 font-bold">→ {currencySymbol}{dec(hike.newAmount, 2)}</span>
                </div>
                <div className="text-[9px] text-amber-500 font-bold uppercase tracking-widest pt-1 border-t border-border/30 font-mono">
                  +{dec(hike.increasePercent, 1)}{tr("% RATE INCREASE")}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Upcoming Pre-Charge Alerts (Due within 7 days or overdue) */}
      {upcomingAlerts.length > 0 && (
        <section className="p-4 sm:p-5 bg-card/30 border border-border rounded-[12px] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-foreground text-xs font-bold font-mono uppercase tracking-wider min-w-0">
              <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{tr("UPCOMING RENEWALS (7D)")}</span>
            </div>
            <span className="text-[10px] font-mono text-muted-foreground uppercase whitespace-nowrap shrink-0">{upcomingAlerts.length}{tr(" DUE SOON")}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {upcomingAlerts.map(({ sub, dueInfo }, idx) => (
              <div
                key={idx}
                onClick={() => setSelectedSubForDetails(sub)}
                className="p-3 surface-instrument hover:border-foreground/40 transition-colors rounded-[10px] text-xs space-y-1.5 shadow-xs cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground uppercase truncate text-xs">{sub.merchant}</span>
                  <span className={cn(
                    "text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-[5px] border uppercase shrink-0",
                    dueInfo.isDueToday ? "bg-amber-500/20 text-amber-500 border-amber-500/40" :
                    dueInfo.isDueTomorrow ? "bg-amber-500/10 text-amber-500 border-amber-500/30" :
                    "bg-secondary text-foreground border-border"
                  )}>
                    {tr(dueInfo.text)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-[11px] font-mono">
                  <span className="text-muted-foreground uppercase text-[10px]">{dueInfo.formattedDate}</span>
                  <span className="font-bold text-foreground">
                    <PrivacyValue>{currencySymbol}{dec(sub.latestAmount, 2)}</PrivacyValue>
                    <span className="text-[9px] text-muted-foreground ml-0.5">/{sub.cadence === "annual" ? tr("YR") : tr("MO")}</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Search + Dynamic Filter Tabs */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/50 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr("Search recurring bills...")}
            className="w-full h-10 pl-9 pr-3 text-base sm:text-xs bg-card border border-border/60 rounded-[8px] focus:outline-none focus:border-foreground/30 font-sans text-foreground placeholder:text-muted-foreground/40"
          />
        </div>

        <HorizontalPillBar className="pb-2">
          {(["all", "monthly", "annual"] as const).map((cad) => {
            const count = cad === "all" 
              ? radarData.subscriptions.length 
              : radarData.subscriptions.filter(s => s.cadence === cad).length
            const isActive = filterCadence === cad

            return (
              <button
                key={cad}
                type="button"
                onClick={() => setFilterCadence(cad)}
                className={cn(
                  "px-3 py-1.5 rounded-[7px] text-[9px] font-mono font-bold uppercase tracking-wider border cursor-pointer select-none transition-all shrink-0 whitespace-nowrap",
                  isActive
                    ? "bg-foreground border-foreground text-background font-black"
                    : "bg-card border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                )}
              >
                {cad === "all" ? tr("ALL") : cad === "monthly" ? tr("MONTHLY") : tr("ANNUAL")} ({count})
              </button>
            )
          })}
        </HorizontalPillBar>
      </div>

      {/* 6. Subscriptions Grid */}
      <div className="space-y-4">
        {filteredSubscriptions.length === 0 ? (
          <div className="p-12 text-center rounded-[10px] surface-instrument space-y-3">
            <CreditCard className="h-10 w-10 mx-auto text-muted-foreground/40" />
            <p className="text-xs font-bold text-muted-foreground uppercase">{tr("NO RECURRING SUBSCRIPTIONS FOUND.")}</p>
            <p className="text-[11px] text-muted-foreground/70 uppercase">{tr("TRY SWITCHING FILTERS OR USE \"+ PIN RECURRING BILL\" TO ADD ONE.")}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 md:gap-5">
            {filteredSubscriptions.map((sub) => {
              const isHiked = sub.status === "price_jump" || (sub.priceChangePercent && sub.priceChangePercent > 5)
              const dueInfo = getDueDateInfo(sub.nextExpectedDate)
              const cat = categories.find(c => (sub.categoryId && c.id === sub.categoryId) || (sub.categoryName && c.name.toUpperCase() === sub.categoryName.toUpperCase()))
              
              return (
                <div
                  key={sub.id}
                  onClick={() => setSelectedSubForDetails(sub)}
                  className={cn(
                    "p-4 sm:p-5 rounded-[10px] surface-instrument hover:border-foreground/20 transition-colors space-y-3.5 flex flex-col justify-between relative group cursor-pointer active:scale-[0.992]",
                    isHiked && "border-amber-500/45"
                  )}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <MerchantTile merchant={sub.merchant} categoryColor={cat?.color} size="md" isRecurring />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm sm:text-base font-bold text-foreground uppercase truncate tracking-tight">{sub.merchant}</div>
                          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase font-mono truncate">
                            {cat && (
                              <div className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                            )}
                            <span className="truncate">{tr(sub.categoryName || "") || tr("RECURRING COMMITMENT")}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {/* Interactive Cadence Toggle Pill */}
                        <button
                          type="button"
                          onClick={(e) => handleToggleCadence(sub.merchant, sub.cadence, e)}
                          title={tr("Click to switch between Monthly and Annual (currently {toUpperCase})", { toUpperCase: sub.cadence.toUpperCase() })}
                          className={cn(
                            "min-h-[32px] px-2.5 py-1 text-[9px] font-mono font-bold uppercase tracking-wider border rounded-[7px] transition-all cursor-pointer flex items-center gap-1.5 hover:border-foreground bg-secondary text-foreground border-border",
                            isHiked && "bg-amber-500/10 text-amber-400 border-amber-500/35"
                          )}
                        >
                          <span>{tr(sub.cadence.toUpperCase())}</span>
                          <RefreshCw className="h-2.5 w-2.5 opacity-60 hover:opacity-100" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between pt-3 border-t border-border/30">
                      <span className="text-[10px] text-muted-foreground uppercase tracking-wider">{tr("LATEST CHARGE")}</span>
                      <div className="flex items-baseline gap-1">
                        <PrivacyValue>
                          <CurrencyFigure amount={sub.latestAmount} symbol={currencySymbol} size="md" className="text-foreground" />
                        </PrivacyValue>
                        <span className="text-[10px] font-mono text-muted-foreground">/{sub.cadence === "annual" ? tr("YR") : tr("MO")}</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border/30 text-[10px] text-muted-foreground flex items-center justify-between font-mono">
                    <div className="flex items-center gap-1.5">
                      {dueInfo.isDueSoon || dueInfo.isOverdue ? (
                        <span className={cn(
                          "text-[9px] font-mono font-bold px-2 py-0.5 rounded-[5px] border uppercase",
                          dueInfo.isDueToday || dueInfo.isDueTomorrow ? "text-amber-400 bg-amber-500/10 border-amber-500/30" :
                          "text-foreground bg-secondary border-border"
                        )}>
                          {tr(dueInfo.text)}
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-muted-foreground/70" />
                          <span>{tr("NEXT: ")}{dueInfo.formattedDate}</span>
                        </div>
                      )}
                    </div>
                    <span className="text-[9px] uppercase opacity-70">
                      {sub.occurrences}{tr("X LOGGED")}</span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 7. Native Slide-Up Drawer: Subscription Details & Cadence Control (Portaled to document.body) */}
      {mounted && typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {selectedSubForDetails && (
            <div 
              className="fixed inset-0 z-[100005] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm"
              onClick={(e) => {
                if (e.target === e.currentTarget) setSelectedSubForDetails(null)
              }}
            >
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 28, stiffness: 320 }}
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0.05, bottom: 0.6 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 70 || info.velocity.y > 350) setSelectedSubForDetails(null)
                }}
                className="w-full sm:max-w-md bg-popover dark:bg-[#101015] border-t sm:border border-border dark:border-white/[0.12] rounded-t-2xl sm:rounded-2xl shadow-[0_-16px_48px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] overflow-hidden flex flex-col font-mono text-xs max-h-[90vh] pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-0"
              >
                {/* Top Drag Handle Indicator */}
                <div className="w-full flex sm:hidden justify-center pt-2.5 pb-1.5 shrink-0">
                  <div className="w-12 h-1 bg-foreground/20 dark:bg-white/[0.22] rounded-full" />
                </div>

                {/* Drawer Header */}
                <div className="px-5 py-3.5 border-b border-border dark:border-white/[0.08] flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-tight">
                    <Radio className="h-4 w-4 text-foreground" />
                    <span className="truncate">{selectedSubForDetails.merchant}</span>
                  </div>
                  <button 
                    type="button" 
                    onClick={() => setSelectedSubForDetails(null)}
                    className="h-9 w-9 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] hover:bg-white/[0.1] border border-border dark:border-white/[0.08] flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Drawer Body */}
                <div className="p-5 md:p-6 space-y-5 overflow-y-auto">
                  {/* Cadence Switcher */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wider">{tr("SUBSCRIPTION CADENCE")}</span>
                    <div className="grid grid-cols-2 gap-1 surface-well p-1 rounded-[10px] border border-border dark:border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => handleSetCadence(selectedSubForDetails.merchant, "monthly")}
                        className={cn(
                          "h-9 rounded-[7px] text-[10px] font-bold uppercase transition-colors cursor-pointer flex items-center justify-center gap-1",
                          selectedSubForDetails.cadence === "monthly" 
                            ? "bg-foreground text-background shadow-sm" 
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <span>{tr("MONTHLY")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetCadence(selectedSubForDetails.merchant, "annual")}
                        className={cn(
                          "h-9 rounded-[7px] text-[10px] font-bold uppercase transition-colors cursor-pointer flex items-center justify-center gap-1",
                          selectedSubForDetails.cadence === "annual" 
                            ? "bg-foreground text-background shadow-sm" 
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <span>{tr("ANNUAL")}</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5 p-3.5 rounded-[10px] surface-instrument">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground uppercase">{tr("LATEST AMOUNT")}</span>
                      <span className="font-bold text-foreground text-sm num-tabular">
                        {currencySymbol}{typeof selectedSubForDetails.latestAmount === "number" ? dec(selectedSubForDetails.latestAmount, 2) : "0.00"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground uppercase">{tr("TOTAL FREQUENCY")}</span>
                      <span className="font-bold text-foreground">{selectedSubForDetails.occurrences || 1}{tr("x detected")}</span>
                    </div>
                    {selectedSubForDetails.nextExpectedDate && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground uppercase">{tr("NEXT ESTIMATED CHARGE")}</span>
                        <span className="font-bold text-foreground">{new Date(selectedSubForDetails.nextExpectedDate).toLocaleDateString(getLocale(), { day: "numeric", month: "short", year: "numeric" })}</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDismiss(selectedSubForDetails.merchant)}
                      className="w-full h-10 rounded-[8px] bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                    >{tr("EXCLUDE FROM RECURRING RADAR")}</button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* 8. Native Draggable Slide-Up Drawer: Pin Recurring Bill (Portaled to document.body) */}
      {mounted && typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {isPinDrawerOpen && (
            <div 
              className="fixed inset-0 z-[100005] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm"
              onClick={(e) => {
                if (e.target === e.currentTarget) setIsPinDrawerOpen(false)
              }}
            >
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 28, stiffness: 320 }}
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0.05, bottom: 0.6 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 70 || info.velocity.y > 350) setIsPinDrawerOpen(false)
                }}
                className="w-full sm:max-w-lg bg-popover dark:bg-[#101015] border-t sm:border border-border dark:border-white/[0.12] rounded-t-2xl sm:rounded-2xl shadow-[0_-16px_48px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] overflow-hidden flex flex-col font-mono text-xs max-h-[92vh] pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-0"
              >
                {/* Drag Handle */}
                <div className="w-full flex sm:hidden justify-center pt-2.5 pb-1.5 shrink-0">
                  <div className="w-12 h-1 bg-foreground/20 dark:bg-white/[0.22] rounded-full" />
                </div>

                {/* Drawer Header */}
                <div className="px-5 py-3.5 border-b border-border dark:border-white/[0.08] flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-tight">
                    <Plus className="h-4 w-4 text-foreground" />
                    <span>{tr("PIN RECURRING BILL / SUBSCRIPTION")}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsPinDrawerOpen(false)}
                    className="h-9 w-9 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] hover:bg-white/[0.1] border border-border dark:border-white/[0.08] flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Drawer Content */}
                <div className="p-5 md:p-6 space-y-5 overflow-y-auto">
                  {/* Search From Statement */}
                  <div className="space-y-2">
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wider">{tr("OPTION 1: PIN RECENT TRANSACTION FROM STATEMENT")}</span>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <input
                        type="text"
                        placeholder={tr("SEARCH TRANSACTION BY MERCHANT NAME...")}
                        value={pinSearch}
                        onChange={(e) => setPinSearch(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 rounded-[8px] bg-foreground/[0.04] dark:bg-white/[0.04] border border-border dark:border-white/[0.12] text-base sm:text-xs uppercase font-mono placeholder:text-muted-foreground/50 focus:outline-none focus:border-foreground"
                      />
                    </div>

                    {pinCandidates.length > 0 && (
                      <div className="border border-border dark:border-white/[0.08] rounded-[10px] divide-y divide-border dark:divide-white/[0.06] max-h-40 overflow-y-auto bg-foreground/[0.02] dark:bg-white/[0.02]">
                        {pinCandidates.map((c, idx) => (
                          <div 
                            key={idx}
                            onClick={() => {
                              setCustomMerchant((c.merchant || c.raw_text || "").toUpperCase())
                              setCustomAmount(dec(Math.abs(parseFloat(c.amount)), 2))
                              setPinSearch("")
                            }}
                            className="p-2.5 flex items-center justify-between hover:bg-foreground/[0.05] dark:hover:bg-white/[0.05] cursor-pointer transition-colors"
                          >
                            <div className="truncate font-bold uppercase text-foreground">
                              {c.merchant || c.raw_text}
                            </div>
                            <span className="text-foreground font-mono font-bold shrink-0 ml-2 num-tabular">
                              {currencySymbol}{dec(Math.abs(parseFloat(c.amount)), 2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="relative flex py-1 items-center">
                    <div className="flex-grow border-t border-border dark:border-white/[0.08]"></div>
                    <span className="flex-shrink mx-3 text-[9px] text-muted-foreground uppercase tracking-widest">{tr("OR ENTER DETAILS")}</span>
                    <div className="flex-grow border-t border-border dark:border-white/[0.08]"></div>
                  </div>

                  {/* Manual Input Form */}
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-muted-foreground uppercase tracking-wider">{tr("SERVICE / MERCHANT NAME")}</label>
                      <input
                        type="text"
                        placeholder={tr("E.G. DOMAIN RENEWAL, CLUB FEE, CAR TAX")}
                        value={customMerchant}
                        onChange={(e) => setCustomMerchant(e.target.value.toUpperCase())}
                        className="w-full h-10 px-3 rounded-[8px] bg-foreground/[0.04] dark:bg-white/[0.04] border border-border dark:border-white/[0.12] text-base sm:text-xs uppercase font-mono placeholder:text-muted-foreground/50 focus:outline-none focus:border-foreground"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase tracking-wider">{tr("BILLING AMOUNT (")}{currencySymbol})</label>
                        <DecimalField
                          type="number"
                          step="0.01"
                          placeholder={dec(0, 2)}
                          value={customAmount}
                          onChange={(e) => setCustomAmount(e.target.value)}
                          className="w-full h-10 px-3 rounded-[8px] bg-foreground/[0.04] dark:bg-white/[0.04] border border-border dark:border-white/[0.12] text-base sm:text-xs font-mono placeholder:text-muted-foreground/50 focus:outline-none focus:border-foreground"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase tracking-wider">{tr("BILLING CADENCE")}</label>
                        <div className="grid grid-cols-2 gap-1 surface-well p-1 rounded-[8px] border border-border dark:border-white/[0.1] h-10">
                          <button
                            type="button"
                            onClick={() => setCustomCadence("monthly")}
                            className={cn(
                              "rounded-[6px] text-[9px] font-bold uppercase transition-colors cursor-pointer flex items-center justify-center",
                              customCadence === "monthly" 
                                ? "bg-foreground text-background" 
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >{tr("MONTHLY")}</button>
                          <button
                            type="button"
                            onClick={() => setCustomCadence("annual")}
                            className={cn(
                              "rounded-[6px] text-[9px] font-bold uppercase transition-colors cursor-pointer flex items-center justify-center",
                              customCadence === "annual" 
                                ? "bg-foreground text-background" 
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >{tr("ANNUAL")}</button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Drawer Footer Actions */}
                  <div className="pt-4 border-t border-border dark:border-white/[0.08] flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleSavePinned(customMerchant, parseFloat(customAmount), customCadence)}
                      className="flex-1 h-11 rounded-[8px] bg-foreground text-background font-bold uppercase tracking-wider text-xs hover:bg-foreground/90 transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{tr("PIN TO RADAR")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPinDrawerOpen(false)}
                      className="px-5 h-11 rounded-[8px] bg-foreground/[0.04] dark:bg-white/[0.04] hover:bg-foreground/[0.09] dark:hover:bg-white/[0.09] text-muted-foreground hover:text-foreground font-bold uppercase tracking-wider text-xs transition-colors cursor-pointer border border-border dark:border-white/[0.1]"
                    >{tr("CANCEL")}</button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* 9. Mobile Floating Action Button (FAB) — sits cleanly 12px above 70px Floating Dock */}
      <button
        onClick={() => setIsPinDrawerOpen(true)}
        className="sm:hidden fixed bottom-[calc(5rem+max(0.5rem,env(safe-area-inset-bottom,0px)))] right-4 z-[99985] h-12 w-12 rounded-xl bg-white text-black font-extrabold shadow-2xl flex items-center justify-center hover:bg-gray-100 border border-white/20 cursor-pointer select-none transition-all active:scale-95"
        aria-label={tr("Pin recurring bill")}
      >
        <Plus className="h-6 w-6 stroke-[3]" />
      </button>
    </div>
  )
}
