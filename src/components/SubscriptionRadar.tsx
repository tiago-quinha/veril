"use client"

import React, { useMemo, useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { 
  CreditCard, 
  TrendingUp, 
  AlertTriangle, 
  Calendar, 
  CheckCircle2, 
  ArrowUpRight, 
  Clock, 
  ShieldCheck, 
  Sparkles,
  Info,
  ChevronRight,
  RotateCcw,
  SlidersHorizontal,
  X,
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
import { toast } from "sonner"
import { t as tr, dec } from "@/lib/i18n"

interface SubscriptionRadarProps {
  expenses: any[]
  cycleStartDate?: string | Date
  cycleEndDate?: string | Date
}

export function SubscriptionRadar({ expenses, cycleStartDate, cycleEndDate }: SubscriptionRadarProps) {
  const { currencySymbol, isPro, profile, user } = useSystem()
  const [filterCadence, setFilterCadence] = useState<"all" | "monthly" | "annual">("all")
  const [dismissedMerchants, setDismissedMerchants] = useState<string[]>([])
  const [cadenceOverrides, setCadenceOverrides] = useState<Record<string, "monthly" | "annual">>({})
  const [selectedSubForDetails, setSelectedSubForDetails] = useState<DetectedSubscription | null>(null)

  // Helper to persist radar preferences to Supabase profile in the background
  const syncRadarPreferencesToBackend = async (
    dismissed: string[],
    overrides: Record<string, "monthly" | "annual">
  ) => {
    if (!user?.id) return
    try {
      const existingPinned = profile?.subscription_radar_preferences?.pinned || []
      await supabase
        .from("profiles")
        .update({
          subscription_radar_preferences: {
            dismissed,
            overrides,
            pinned: existingPinned
          }
        })
        .eq("id", user.id)
    } catch (err) {
      console.error("Background sync of radar preferences failed:", err)
    }
  }

  // Load dismissed merchants & cadence overrides from profile or localStorage
  useEffect(() => {
    try {
      const profileRadar = profile?.subscription_radar_preferences
      const storedDismissed = localStorage.getItem("veril_dismissed_subscriptions")
      const storedOverrides = localStorage.getItem("veril_subscription_cadence_overrides")

      const parsedDismissed: string[] = profileRadar?.dismissed || (storedDismissed ? JSON.parse(storedDismissed) : [])
      const parsedOverrides: Record<string, "monthly" | "annual"> = profileRadar?.overrides || (storedOverrides ? JSON.parse(storedOverrides) : {})

      setDismissedMerchants(parsedDismissed)
      setCadenceOverrides(parsedOverrides)

      if (profileRadar?.dismissed) {
        localStorage.setItem("veril_dismissed_subscriptions", JSON.stringify(parsedDismissed))
      }
      if (profileRadar?.overrides) {
        localStorage.setItem("veril_subscription_cadence_overrides", JSON.stringify(parsedOverrides))
      }
    } catch (e) {}
  }, [profile?.subscription_radar_preferences])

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
    syncRadarPreferencesToBackend(dismissedMerchants, updated)
  }

  const handleToggleCadence = (merchantName: string, currentCadence: "monthly" | "annual", e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    const nextCadence: "monthly" | "annual" = currentCadence === "monthly" ? "annual" : "monthly"
    handleSetCadence(merchantName, nextCadence, e)
  }

  const handleDismiss = (merchantName: string) => {
    const updated = Array.from(new Set([...dismissedMerchants, merchantName.toUpperCase()]))
    setDismissedMerchants(updated)
    try {
      localStorage.setItem("veril_dismissed_subscriptions", JSON.stringify(updated))
      toast.success(tr("{toUpperCase} EXCLUDED FROM RADAR", { toUpperCase: merchantName.toUpperCase() }))
    } catch (e) {}
    setSelectedSubForDetails(null)
    syncRadarPreferencesToBackend(updated, cadenceOverrides)
  }

  const handleResetDismissed = () => {
    setDismissedMerchants([])
    try {
      localStorage.removeItem("veril_dismissed_subscriptions")
      toast.success(tr("RESTORED ALL EXCLUDED SUBSCRIPTIONS"))
    } catch (e) {}
    syncRadarPreferencesToBackend([], cadenceOverrides)
  }

  const radarData = useMemo(() => {
    return detectRecurringCadence(
      expenses || [], 
      cycleStartDate, 
      cycleEndDate, 
      dismissedMerchants,
      cadenceOverrides
    )
  }, [expenses, cycleStartDate, cycleEndDate, dismissedMerchants, cadenceOverrides])

  const filteredSubscriptions = useMemo(() => {
    if (filterCadence === "all") return radarData.subscriptions
    return radarData.subscriptions.filter(s => s.cadence === filterCadence)
  }, [radarData.subscriptions, filterCadence])

  const totalMonthly = radarData.totalMonthlyCommitment
  const totalAnnual = radarData.totalAnnualCommitment
  const hikeCount = radarData.priceIncreases.length

  return (
    <div className="space-y-8 font-mono">
      {/* Excluded Restoral Banner if items were dismissed */}
      {dismissedMerchants.length > 0 && (
        <div className="p-3 bg-secondary/40 border border-border flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground font-mono uppercase text-[11px]">
            <Info className="h-4 w-4 shrink-0 text-foreground" />
            <span>{dismissedMerchants.length}{tr(" SUBSCRIPTION")}{dismissedMerchants.length !== 1 ? "S" : ""}{tr(" CURRENTLY EXCLUDED")}</span>
          </div>
          <button
            type="button"
            onClick={handleResetDismissed}
            className="h-7 px-3 bg-foreground text-background font-bold text-[10px] uppercase tracking-wider hover:bg-foreground/90 transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{tr("RESTORE ALL (")}{dismissedMerchants.length})</span>
          </button>
        </div>
      )}

      {/* 1. Executive Metric Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Monthly Commitment */}
        <Tilt rotationFactor={6} className="p-5 md:p-6 space-y-3 bg-card/20 border border-border relative group overflow-hidden flex flex-col justify-between glow-card">
          <ClippedCircle circleClassName="bg-foreground/5" circleSize={300} />
          <div className="space-y-1 z-10">
            <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground border-b border-dotted border-muted-foreground/30 w-fit">{tr("MONTHLY RECURRING")}</span>
            <div className="text-2xl md:text-3xl font-bold tracking-tighter text-foreground z-10">
              <PrivacyValue><CurrencyFigure amount={totalMonthly} symbol={currencySymbol} size="lg" /></PrivacyValue>
              <span className="text-xs font-normal text-muted-foreground ml-1">{tr("/MO")}</span>
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground font-mono uppercase z-10">{tr("FIXED OVERHEAD ACROSS ")}{radarData.subscriptions.length}{radarData.subscriptions.length !== 1 ? tr(" ACTIVE SERVICES") : tr(" ACTIVE SERVICE")}.
          </p>
        </Tilt>

        {/* Metric 2: Annual Projected Cost */}
        <Tilt rotationFactor={6} className="p-5 md:p-6 space-y-3 bg-card/20 border border-border relative group overflow-hidden flex flex-col justify-between glow-card">
          <ClippedCircle circleClassName="bg-foreground/5" circleSize={300} />
          <div className="space-y-1 z-10">
            <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground border-b border-dotted border-muted-foreground/30 w-fit">{tr("ANNUAL PROJECTED")}</span>
            <div className="text-2xl md:text-3xl font-bold tracking-tighter text-foreground z-10">
              <PrivacyValue><CurrencyFigure amount={totalAnnual} symbol={currencySymbol} size="lg" /></PrivacyValue>
              <span className="text-xs font-normal text-muted-foreground ml-1">{tr("/YR")}</span>
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground font-mono uppercase z-10">{tr("ESTIMATED 12-MONTH RECURRING OUTFLOW.")}</p>
        </Tilt>

        {/* Metric 3: Active Subscriptions */}
        <Tilt rotationFactor={6} className="p-5 md:p-6 space-y-3 bg-card/20 border border-border relative group overflow-hidden flex flex-col justify-between glow-card">
          <ClippedCircle circleClassName="bg-foreground/5" circleSize={300} />
          <div className="space-y-1 z-10">
            <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground border-b border-dotted border-muted-foreground/30 w-fit">{tr("DETECTED SERVICES")}</span>
            <div className="text-2xl md:text-3xl font-bold tracking-tighter text-foreground z-10">
              {radarData.subscriptions.length}
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground font-mono uppercase z-10">{tr("AUTOMATED RECURRENCE ENGINE.")}</p>
        </Tilt>

        {/* Metric 4: Silent Price Hikes */}
        <Tilt rotationFactor={6} className="p-5 md:p-6 space-y-3 bg-card/20 border border-border relative group overflow-hidden flex flex-col justify-between glow-card">
          <ClippedCircle circleClassName="bg-foreground/5" circleSize={300} />
          <div className="space-y-1 z-10">
            <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground border-b border-dotted border-muted-foreground/30 w-fit">{tr("PRICE HIKES FLAGGED")}</span>
            <div className={cn(
              "text-2xl md:text-3xl font-bold tracking-tighter z-10",
              hikeCount > 0 ? "text-amber-500" : "text-foreground"
            )}>
              {hikeCount}
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground font-mono uppercase z-10">
            {hikeCount > 0 ? tr("UNANNOUNCED RATE INCREASES DETECTED.") : tr("ZERO PRICE JUMPS DETECTED.")}
          </p>
        </Tilt>
      </div>

      {/* 1.5 "Next Up" Horizontal Renewals Runway */}
      {radarData.subscriptions.length > 0 && (() => {
        const nowTs = Date.now()
        const upcomingSorted = [...radarData.subscriptions]
          .map((sub) => {
            const nextTs = Date.parse(sub.nextExpectedDate)
            const daysUntil = isNaN(nextTs) ? 999 : Math.ceil((nextTs - nowTs) / 86400000)
            return { sub, daysUntil }
          })
          .filter((item) => item.daysUntil >= -1 && item.daysUntil <= 35)
          .sort((a, b) => a.daysUntil - b.daysUntil)
          .slice(0, 6)

        if (upcomingSorted.length === 0) return null

        return (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.16em] text-muted-foreground">
              <span>{tr("NEXT UP · UPCOMING RENEWALS")}</span>
              <span>{upcomingSorted.length}{tr(" SCHEDULED")}</span>
            </div>
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-hide">
              {upcomingSorted.map(({ sub, daysUntil }) => {
                const badge =
                  daysUntil <= 0
                    ? tr("TODAY")
                    : daysUntil === 1
                      ? "TOMORROW"
                      : `IN ${daysUntil}D`
                const isSoon = daysUntil <= 3
                return (
                  <button
                    key={sub.merchant}
                    type="button"
                    onClick={() => setSelectedSubForDetails(sub)}
                    className="shrink-0 flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] surface-instrument hover:border-foreground/25 transition-colors cursor-pointer active:scale-[0.98]"
                  >
                    <MerchantTile merchant={sub.merchant} size="sm" isRecurring />
                    <div className="text-left min-w-0">
                      <p className="text-[11px] font-mono font-bold uppercase text-foreground truncate max-w-[115px]">
                        {sub.merchant}
                      </p>
                      <span
                        className={cn(
                          "text-[9px] font-mono uppercase font-semibold",
                          isSoon ? "text-amber-400" : "text-muted-foreground"
                        )}
                      >
                        {badge}
                      </span>
                    </div>
                    <div className="pl-2 border-l border-border/50">
                      <PrivacyValue>
                        <CurrencyFigure amount={sub.latestAmount} symbol={currencySymbol} size="xs" className="text-foreground font-mono" />
                      </PrivacyValue>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        )
      })()}

      {/* 2. Silent Price Hike Banner (if any) */}
      {radarData.priceIncreases.length > 0 && (
        <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-2">
          <div className="flex items-center gap-2 text-amber-500 text-xs font-bold uppercase tracking-wider">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{tr("SUBSCRIPTION PRICE INCREASE DETECTED")}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-1">
            {radarData.priceIncreases.map((hike, idx) => (
              <div key={idx} className="p-3 bg-background/80 border border-border rounded-lg text-xs space-y-1">
                <div className="font-bold text-foreground uppercase truncate">{hike.merchant}</div>
                <div className="text-[11px] text-muted-foreground flex items-center justify-between font-mono">
                  <span>{tr("WAS ")}{currencySymbol}{dec(hike.previousAmount, 2)}</span>
                  <span className="text-amber-500 font-bold">→ {currencySymbol}{dec(hike.newAmount, 2)}</span>
                </div>
                <div className="text-[9px] text-amber-500 font-bold uppercase tracking-widest">
                  +{dec(hike.increasePercent, 1)}{tr("% RATE INCREASE")}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Subscriptions Explorer & Filter */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/40 pb-3">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-foreground" />
              <span>{tr("ACTIVE RECURRING RADAR")}</span>
            </h3>
            <p className="text-[11px] text-muted-foreground font-mono uppercase">{tr("INSTANT REGISTRY MATCHING & CADENCE DRIFT DETECTION.")}</p>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
            <div className="flex items-center gap-1">
              {(["all", "monthly", "annual"] as const).map((cad) => (
                <button
                  key={cad}
                  type="button"
                  onClick={() => setFilterCadence(cad)}
                  className={cn(
                    "px-3 py-1 text-[10px] uppercase font-bold tracking-wider transition-colors cursor-pointer border rounded-none",
                    filterCadence === cad
                      ? "bg-foreground text-background border-foreground"
                      : "bg-secondary/40 text-muted-foreground hover:text-foreground border-border hover:bg-secondary"
                  )}
                >
                  {cad.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredSubscriptions.length === 0 ? (
          <div className="p-12 text-center border border-border/40 bg-card/10 space-y-2 rounded-xl">
            <CreditCard className="h-8 w-8 mx-auto text-muted-foreground/50" />
            <p className="text-xs text-muted-foreground uppercase">{tr("NO RECURRING SUBSCRIPTIONS DETECTED FOR THIS FILTER.")}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredSubscriptions.map((sub) => {
              const isHiked = sub.status === "price_jump" || (sub.priceChangePercent && sub.priceChangePercent > 5)
              const isManualOverride = sub.source === "user_pinned" || cadenceOverrides[sub.merchant.toUpperCase()] !== undefined
              
              return (
                <div
                  key={sub.id}
                  onClick={() => setSelectedSubForDetails(sub)}
                  className={cn(
                    "p-4 bg-card/40 hover:bg-card/70 border border-border transition-all space-y-3 rounded-xl flex flex-col justify-between relative group cursor-pointer",
                    isHiked && "border-amber-500/40"
                  )}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-foreground uppercase truncate tracking-tight">{sub.merchant}</div>
                        <div className="text-[10px] text-muted-foreground uppercase font-mono truncate">
                          {tr(sub.categoryName || "") || tr("RECURRING OVERHEAD")}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {/* Interactive Cadence Toggle Pill */}
                        <button
                          type="button"
                          onClick={(e) => handleToggleCadence(sub.merchant, sub.cadence, e)}
                          title={tr("Click to switch between Monthly and Annual (currently {toUpperCase})", { toUpperCase: sub.cadence.toUpperCase() })}
                          className={cn(
                            "px-2 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider border rounded transition-all cursor-pointer flex items-center gap-1 hover:border-foreground bg-secondary text-foreground border-border",
                            isHiked && "bg-amber-500/10 text-amber-500 border-amber-500/30"
                          )}
                        >
                          <span>{tr(sub.cadence.toUpperCase())}</span>
                          <RefreshCw className="h-2.5 w-2.5 opacity-50 hover:opacity-100" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between pt-2 border-t border-border/30">
                      <span className="text-[10px] text-muted-foreground uppercase tracking-wider">{tr("LATEST CHARGE")}</span>
                      <span className="text-base font-bold text-foreground font-mono">
                        <PrivacyValue>{currencySymbol}{dec(sub.latestAmount, 2)}</PrivacyValue>
                        <span className="text-[10px] text-muted-foreground ml-1">/{sub.cadence === "annual" ? tr("YR") : tr("MO")}</span>
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-border/30 text-[10px] text-muted-foreground flex items-center justify-between font-mono">
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-3 w-3 text-muted-foreground/70" />
                      <span>{tr("NEXT: ")}{sub.nextExpectedDate.split("T")[0]}</span>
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

      {/* Subscription Details & Explicit Cadence Switcher — Native Draggable Bottom Drawer */}
      <AnimatePresence>
        {selectedSubForDetails && (
          <div
            className="fixed inset-0 z-[100003] flex items-end justify-center bg-black/70 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedSubForDetails(null)
            }}
          >
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 360 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.05, bottom: 0.6 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 70 || info.velocity.y > 350) setSelectedSubForDetails(null)
              }}
              className="w-full max-w-md bg-popover dark:bg-[#101015] border-t sm:border border-border dark:border-white/[0.1] rounded-t-2xl sm:rounded-2xl sm:mb-6 shadow-2xl px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2 space-y-4 text-xs font-mono"
            >
              <div className="w-12 h-1 bg-muted-foreground/30 rounded-full mx-auto my-2 cursor-grab active:cursor-grabbing" />
              <div className="flex items-center justify-between border-b border-border/40 pb-3">
                <div className="flex items-center gap-2.5">
                  <MerchantTile merchant={selectedSubForDetails.merchant} size="sm" isRecurring />
                  <span className="font-bold uppercase text-foreground">{selectedSubForDetails.merchant}</span>
                </div>
                <button 
                  type="button" 
                  onClick={() => setSelectedSubForDetails(null)}
                  className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 py-1">
                {/* Cadence Selector Switcher */}
                <div className="space-y-1.5">
                  <span className="text-[10px] text-muted-foreground uppercase tracking-wider">{tr("SUBSCRIPTION CADENCE")}</span>
                  <div className="grid grid-cols-2 gap-1.5 surface-well p-1 rounded-[8px]">
                    <button
                      type="button"
                      onClick={() => handleSetCadence(selectedSubForDetails.merchant, "monthly")}
                      className={cn(
                        "h-8 rounded-[6px] text-[10px] font-bold uppercase transition-colors cursor-pointer flex items-center justify-center gap-1",
                        selectedSubForDetails.cadence === "monthly" 
                          ? "bg-foreground text-background" 
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span>{tr("MONTHLY")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetCadence(selectedSubForDetails.merchant, "annual")}
                      className={cn(
                        "h-8 rounded-[6px] text-[10px] font-bold uppercase transition-colors cursor-pointer flex items-center justify-center gap-1",
                        selectedSubForDetails.cadence === "annual" 
                          ? "bg-foreground text-background" 
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span>{tr("ANNUAL")}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-border/30">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground uppercase">{tr("LATEST AMOUNT")}</span>
                    <span className="font-bold text-foreground">{currencySymbol}{dec(selectedSubForDetails.latestAmount, 2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground uppercase">{tr("FREQUENCY")}</span>
                    <span className="font-bold text-foreground">{selectedSubForDetails.occurrences}{tr("X DETECTED")}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground uppercase">{tr("NEXT ESTIMATED CHARGE")}</span>
                    <span className="font-bold text-foreground">{selectedSubForDetails.nextExpectedDate.split("T")[0]}</span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-border/40 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDismiss(selectedSubForDetails.merchant)}
                  className="w-full h-10 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer rounded-[8px]"
                >{tr("EXCLUDE FROM SUBSCRIPTION RADAR")}</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
