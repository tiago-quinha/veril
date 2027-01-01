"use client"

import React, { useState, useMemo, useEffect, useRef } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { ResponsiveContainer, XAxis, YAxis, Tooltip as RechartsTooltip, Area as RechartsArea, AreaChart as RechartsAreaChart, CartesianGrid, ReferenceLine } from "recharts"
import Link from "next/link"
import { Skeleton } from "@/components/ui/skeleton"
import { DashboardChart } from "@/components/DashboardChart"
import { CollapsibleSection, AnimatedHeight, BLENDER_EASE } from "@/components/ui/collapsible-section"
import { Button } from "@/components/ui/button"
import { ProLockOverlay } from "@/components/ProLockOverlay"
import { Download, TrendingUp, TrendingDown, Wallet, ArrowUpRight, Banknote, ChevronLeft, CalendarDays, ChevronRight, Landmark, Target, AlertTriangle, CheckCircle2, Zap, Brain, Sparkles, ChevronDown, Loader2, CalendarRange, CreditCard, Tag, Sliders, SlidersHorizontal, Smartphone, Shield, Cpu, LayoutDashboard, PiggyBank, Upload, Plus, Home, Globe } from "lucide-react"
import { cn } from "@/lib/utils"
import { useRouter } from "next/navigation"
import { NumberTicker } from "@/components/ui/number-ticker"
import { PrivacyValue } from "@/components/ui/privacy-value"
import { useSystem } from "@/lib/SystemContext"
import { syncWidgetData } from "@/lib/widget-sync"
import { CycleMobileBar } from "@/components/ui/cycle-mobile-bar"
import { useCycleSwipe } from "@/hooks/useCycleSwipe"
import { SwipeCycleWrapper } from "@/components/ui/swipe-cycle-wrapper"

import { Tilt } from "@/components/unlumen-ui/tilt"
import { ClippedCircle } from "@/components/unlumen-ui/clipped-circle"
import { MagneticButton } from "@/components/unlumen-ui/magnetic-button"
import { UnnamedTransactionResolver } from "@/components/UnnamedTransactionResolver"
import { QuickAnomalyCheckIn } from "@/components/QuickAnomalyCheckIn"
import { GlowingBadge } from "@/components/unlumen-ui/glowing-badge"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { MerchantTile } from "@/components/ui/merchant-tile"
import { ImpulseSimulatorStrip } from "@/components/dashboard/ImpulseSimulatorStrip"
import { buildCycleBriefing } from "@/lib/briefing-engine"
import { mainBalance } from "@/lib/wallets"
import { SplitPrompt } from "@/components/SplitPrompt"
import { enrichMerchant, formatDayGroupLabel } from "@/lib/merchant-enrichment"

interface CurvePoint {
  inflow: number
  outflow: number
}

import { runEmpiricalProjection, triggerBackgroundProjectionRecalc, invalidateProjectionCache } from "@/lib/projection-engine"

function simulateExpertDailyProjection(
  pastExpenses: any[],
  currentExpenses: any[],
  currentCycle: any,
  today: Date,
  daysElapsed: number,
  totalDaysInCycle: number,
  overrides: any[] = [],
  decayRate: number = 0.12,
  targetMonthlySpend: number = 1500,
  startingBalance: number = 0,
  dismissedMerchants: string[] = []
) {
  // Convert decayRate (lambda) to halfLifeDays: halfLifeDays = ln(2) / decayRate
  const halfLifeDays = Math.log(2) / (decayRate || 0.12)
  
  const result = runEmpiricalProjection({
    pastExpenses,
    currentExpenses,
    currentCycle,
    today,
    daysElapsed,
    totalDaysInCycle,
    overrides,
    halfLifeDays,
    targetMonthlySpend,
    startingBalance,
    dismissedMerchants
  })

  return {
    dailySpend: result.dailySpend,
    dailySpendOptimistic: result.dailySpendOptimistic,
    dailySpendPessimistic: result.dailySpendPessimistic,
    dailyInflow: result.dailyInflow,
    projectedTotalOut: result.projectedTotalSpend,
    projectedTotalIn: result.projectedTotalInflow,
    projectedEndingBalance: result.projectedEndingBalance,
    currentDailyVariableBurn: result.currentDailyVariableBurn,
    blendedDailyBurn: result.blendedDailyBurn,
    daysRemaining: result.daysRemaining,
    empiricalMetrics: result.empiricalMetrics,
    upcomingBills: result.upcomingBills
  }
}

const calculateStartBalance = (cycleStartDateStr: string, allBalances: any[], txs: any[]) => {
  const cycleStartDate = new Date(cycleStartDateStr)
  const snapshot = allBalances
    .filter(b => new Date(b.date) <= cycleStartDate)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]

  if (!snapshot) return 0

  const snapDate = new Date(snapshot.date)
  const snapAmount = parseFloat(snapshot.amount) || 0

  const transitionTxSum = txs
    .filter(tx => {
      const txDate = new Date(tx.date)
      return txDate >= snapDate && txDate < cycleStartDate
    })
    .reduce((sum, tx) => sum + (parseFloat(tx.amount) || 0), 0)

  return snapAmount + transitionTxSum
}

interface DashboardViewProps {
  expenses?: any[]
  allExpenses?: any[]
  categories?: any[]
  budgets?: any[]
  allBudgets?: any[]
  balances?: any[]
  /** Set when showing one separate card instead of the main account. */
  cardId?: string
  spendLimitOverride?: number
  accountSwitcher?: React.ReactNode
  cycles?: any[]
  currentCycleId: string
  injectedStartBalance?: number
  previousExpenses?: any[]
  previousStartBalance?: number
  allPastExpenses?: any[]
  paycheckKeyword?: string
  targetMonthlyIncome?: number
  targetMonthlySpend?: number
}

export function DashboardView({ 
  expenses: initialExpenses = [],
  allExpenses = [],
  categories = [], 
  budgets = [], 
  allBudgets = [],
  balances = [], 
  cardId,
  spendLimitOverride,
  accountSwitcher,
  cycles = [], 
  currentCycleId, 
  injectedStartBalance: initialStartBalance = 0, 
  previousExpenses: initialPreviousExpenses = [], 
  previousStartBalance: initialPreviousStartBalance = 0,
  allPastExpenses: initialAllPastExpenses = [],
  paycheckKeyword,
  targetMonthlyIncome = 2500,
  targetMonthlySpend = 1500
}: DashboardViewProps) {
  const router = useRouter()
  const [selectedCycleId, setSelectedCycleId] = useState<string>(currentCycleId || cycles[0]?.id || "")
  const [viewMode, setViewMode] = useState<'graph' | 'calendar' | 'all-time'>('graph')
  const [navigationDirection, setNavigationDirection] = useState<'prev' | 'next' | null>(null)
  const { setAuditPanelOpen, setActiveTransactionId, currencySymbol, language, decayWeight, isPro, isLoading, setSettingsOpen, setSettingsActiveTab, setSubscriptionOnly, profile, user, refreshProfile, chartCurve } = useSystem()

  // Optimistic real-time expenses state
  const [liveAllExpenses, setLiveAllExpenses] = useState<any[]>(() => {
    return (allExpenses && allExpenses.length > 0) ? allExpenses : initialExpenses
  })

  useEffect(() => {
    if (allExpenses && allExpenses.length > 0) {
      setLiveAllExpenses(allExpenses)
    } else if (initialExpenses && initialExpenses.length > 0) {
      setLiveAllExpenses(initialExpenses)
    }
  }, [allExpenses, initialExpenses])

  // Optimistic real-time budgets state
  const [liveBudgets, setLiveBudgets] = useState<any[]>(() => (budgets && budgets.length > 0) ? budgets : (allBudgets || []))

  useEffect(() => {
    if (budgets && budgets.length > 0) {
      setLiveBudgets(budgets)
    } else if (allBudgets && allBudgets.length > 0) {
      setLiveBudgets(allBudgets)
    }
  }, [budgets, allBudgets])

  // Sync budgets dynamically on window event or when user modifies budgets in /budgets
  useEffect(() => {
    const handleBudgetsUpdated = async () => {
      if (user?.id) {
        const { data } = await supabase
          .from("budgets")
          .select("*")
          .eq("user_id", user.id)
        if (data) {
          setLiveBudgets(data)
        }
      }
      invalidateProjectionCache()
      router.refresh()
    }
    window.addEventListener("veril_budget_updated", handleBudgetsUpdated)
    return () => window.removeEventListener("veril_budget_updated", handleBudgetsUpdated)
  }, [user?.id, router])

  // Listen to global transaction updates across any resolver drawer
  useEffect(() => {
    const handleTxUpdated = (e: any) => {
      const updatedTx = e.detail
      if (updatedTx?.id) {
        setLiveAllExpenses(prev => prev.map(item => String(item.id) === String(updatedTx.id) ? { ...item, ...updatedTx } : item))
      }
    }
    window.addEventListener("verilTransactionUpdated", handleTxUpdated)
    return () => window.removeEventListener("verilTransactionUpdated", handleTxUpdated)
  }, [])

  const dashboardChartRef = useRef<HTMLDivElement>(null)
  const [isDashboardTooltipDismissed, setIsDashboardTooltipDismissed] = useState(false)

  useEffect(() => {
    const handlePointerDownOutsideDashboardChart = (e: MouseEvent | TouchEvent) => {
      if (dashboardChartRef.current && !dashboardChartRef.current.contains(e.target as Node)) {
        setIsDashboardTooltipDismissed(true)
      }
    }

    document.addEventListener("pointerdown", handlePointerDownOutsideDashboardChart)
    document.addEventListener("touchstart", handlePointerDownOutsideDashboardChart, { passive: true })
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutsideDashboardChart)
      document.removeEventListener("touchstart", handlePointerDownOutsideDashboardChart)
    }
  }, [])

  useEffect(() => {
    if (currentCycleId) {
      setSelectedCycleId(currentCycleId)
    }
  }, [currentCycleId])

  const currentCycle = useMemo(() => {
    return cycles.find(c => c.id === selectedCycleId) || cycles[0] || null
  }, [cycles, selectedCycleId])

  const currentIndex = useMemo(() => {
    return cycles.findIndex(c => c.id === (currentCycle?.id || ""))
  }, [cycles, currentCycle])

  const dataset = useMemo(() => {
    return liveAllExpenses
  }, [liveAllExpenses])

  // In-memory instant cycle expenses
  const expenses = useMemo(() => {
    if (!currentCycle) return dataset
    const start = new Date(currentCycle.startDate).getTime()
    const end = currentCycle.endDate ? new Date(currentCycle.endDate).getTime() : Infinity
    return dataset.filter(tx => {
      const t = new Date(tx.date).getTime()
      return t >= start && t < end
    })
  }, [dataset, currentCycle])

  // In-memory past expenses before current cycle start
  const allPastExpenses = useMemo(() => {
    if (!currentCycle) return []
    const start = new Date(currentCycle.startDate).getTime()
    return dataset.filter(tx => new Date(tx.date).getTime() < start)
  }, [dataset, currentCycle])

  const previousCycle = useMemo(() => {
    return (currentIndex !== -1 && currentIndex < cycles.length - 1) ? cycles[currentIndex + 1] : null
  }, [cycles, currentIndex])

  const previousExpenses = useMemo(() => {
    if (!previousCycle) return []
    const pStart = new Date(previousCycle.startDate).getTime()
    const pEnd = previousCycle.endDate ? new Date(previousCycle.endDate).getTime() : Infinity
    return dataset.filter(tx => {
      const t = new Date(tx.date).getTime()
      return t >= pStart && t < pEnd
    })
  }, [dataset, previousCycle])

  const injectedStartBalance = useMemo(() => {
    if (!currentCycle) return initialStartBalance || 0
    return calculateStartBalance(currentCycle.startDate, balances, allPastExpenses)
  }, [currentCycle, balances, allPastExpenses, initialStartBalance])

  const previousStartBalance = useMemo(() => {
    if (!previousCycle) return initialPreviousStartBalance || 0
    const pastBeforePrev = dataset.filter(tx => new Date(tx.date).getTime() < new Date(previousCycle.startDate).getTime())
    return calculateStartBalance(previousCycle.startDate, balances, pastBeforePrev)
  }, [previousCycle, balances, dataset, initialPreviousStartBalance])

  // DATA CALCULATIONS (memoized to avoid re-iterating expenses on every render)
  const { totalOut, totalAnomalies, cleanTotalOut, totalIn, netChange, cycleEndBalance, netFlow } = useMemo(() => {
    let _totalOut = 0, _totalAnomalies = 0, _totalIn = 0, _netChange = 0
    for (const exp of expenses) {
      const amt = parseFloat(exp.amount) || 0
      _netChange += amt
      if (amt < 0) {
        const absAmt = Math.abs(amt)
        _totalOut += absAmt
        if (exp.is_anomaly) _totalAnomalies += absAmt
      } else if (amt > 0) {
        _totalIn += amt
      }
    }
    return {
      totalOut: _totalOut,
      totalAnomalies: _totalAnomalies,
      cleanTotalOut: _totalOut - _totalAnomalies,
      totalIn: _totalIn,
      netChange: _netChange,
      cycleEndBalance: injectedStartBalance + _netChange,
      netFlow: _totalIn - _totalOut,
    }
  }, [expenses, injectedStartBalance])

  // Memoized all-time aggregate totals (cached across viewMode toggles for 0ms switching)
  const allTimeTotals = useMemo(() => {
    let _allOut = 0, _allIn = 0, _allAnomalies = 0, _allNet = 0
    let minTs = Infinity
    for (const exp of dataset) {
      const amt = parseFloat(exp.amount) || 0
      const ts = new Date(exp.date).getTime()
      if (ts < minTs) minTs = ts
      _allNet += amt
      if (amt < 0) {
        const absAmt = Math.abs(amt)
        _allOut += absAmt
        if (exp.is_anomaly) _allAnomalies += absAmt
      } else if (amt > 0) {
        _allIn += amt
      }
    }
    
    const firstTxDate = Number.isFinite(minTs) ? new Date(minTs) : new Date()
    const now = new Date()
    const monthsElapsed = Math.max(1, ((now.getFullYear() - firstTxDate.getFullYear()) * 12) + (now.getMonth() - firstTxDate.getMonth()) + 1)
    // Calculate live current position (latest snapshot + all transactions since snapshot)
    let latestSnap: any = null
    let latestSnapTs = -Infinity
    for (const b of balances) {
      const bTs = new Date(b.date).getTime()
      if (bTs > latestSnapTs) {
        latestSnapTs = bTs
        latestSnap = b
      }
    }
    let liveCurrentPosition = 0
    if (latestSnap) {
      const snapAmount = parseFloat(latestSnap.amount) || 0
      let txSinceSnap = 0
      for (const tx of dataset) {
        if (new Date(tx.date).getTime() >= latestSnapTs) {
          txSinceSnap += parseFloat(tx.amount) || 0
        }
      }
      liveCurrentPosition = snapAmount + txSinceSnap
    } else {
      liveCurrentPosition = _allNet
    }
    
    return {
      allOut: _allOut,
      allIn: _allIn,
      allNet: _allNet,
      allAnomalies: _allAnomalies,
      cleanAllOut: _allOut - _allAnomalies,
      latestBalance: liveCurrentPosition,
      monthsElapsed
    }
  }, [dataset, balances])

  const daysElapsed = useMemo(() => {
    if (!currentCycle) return 1
    const start = new Date(currentCycle.startDate)
    const end = currentCycle.endDate ? new Date(currentCycle.endDate) : new Date()
    const startUtc = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
    const endUtc = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate())
    const diffDays = Math.floor((endUtc - startUtc) / (1000 * 60 * 60 * 24))
    return Math.max(1, diffDays + 1)
  }, [currentCycle])

  const totalDaysInCycle = useMemo(() => {
    if (!currentCycle) return 30
    if (currentCycle.endDate) {
      const start = new Date(currentCycle.startDate)
      const end = new Date(currentCycle.endDate)
      const startUtc = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
      const endUtc = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate())
      return Math.max(1, Math.round((endUtc - startUtc) / (1000 * 60 * 60 * 24)))
    }
    // Active cycle: compute average from historical completed cycles
    const completedCycles = (cycles || []).filter((c: any) => c.endDate && c.startDate)
    if (completedCycles.length > 0) {
      const lengths = completedCycles.map((c: any) => {
        const s = new Date(c.startDate)
        const e = new Date(c.endDate)
        return Math.max(1, Math.round((Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate()) - Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate())) / 86400000))
      })
      const avgLen = Math.round(lengths.reduce((a: number, b: number) => a + b, 0) / lengths.length)
      return Math.max(daysElapsed, avgLen)
    }
    // Fallback: actual days in start month
    const start = new Date(currentCycle.startDate)
    const daysInMonth = new Date(start.getUTCFullYear(), start.getUTCMonth() + 1, 0).getUTCDate()
    return Math.max(daysElapsed, daysInMonth)
  }, [currentCycle, daysElapsed, cycles])
  const startDate = useMemo(
    () => (currentCycle?.startDate ? new Date(currentCycle.startDate) : new Date()),
    [currentCycle?.startDate]
  )
  const todayDayKey = new Date().toISOString().slice(0, 10)
  const today = useMemo(() => new Date(), [todayDayKey])

  const isCurrentCycle = currentIndex === 0 || !currentCycle?.endDate

  const [overrides, setOverrides] = useState<any[]>([])
  useEffect(() => {
    const loadOverrides = () => {
      try {
        if (profile && profile.projection_overrides) {
          setOverrides(profile.projection_overrides)
        } else {
          const stored = localStorage.getItem("veril_cycle_overrides")
          if (stored) setOverrides(JSON.parse(stored))
          else setOverrides([])
        }
      } catch (e) {}
    }
    loadOverrides()
    window.addEventListener("veril_overrides_updated", loadOverrides)
    return () => window.removeEventListener("veril_overrides_updated", loadOverrides)
  }, [selectedCycleId, profile])

  const [radarDismissed, setRadarDismissed] = useState<string[]>([])
  useEffect(() => {
    const loadRadarDismissed = () => {
      try {
        if (profile?.subscription_radar_preferences?.dismissed) {
          setRadarDismissed(profile.subscription_radar_preferences.dismissed)
        } else if (typeof window !== "undefined") {
          const stored = localStorage.getItem("veril_dismissed_subscriptions")
          if (stored) setRadarDismissed(JSON.parse(stored))
          else setRadarDismissed([])
        }
      } catch {}
    }
    loadRadarDismissed()
    window.addEventListener("veril_radar_updated", loadRadarDismissed)
    return () => window.removeEventListener("veril_radar_updated", loadRadarDismissed)
  }, [profile?.subscription_radar_preferences])

  // Realtime Database & In-App Transaction and Budget Sync
  useEffect(() => {
    const handleDataInvalidation = async () => {
      if (user?.id) {
        const { data } = await supabase
          .from("budgets")
          .select("*")
          .eq("user_id", user.id)
        if (data) {
          setLiveBudgets(data)
        }
      }
      invalidateProjectionCache()
      router.refresh()
    }

    const filter = user?.id ? `user_id=eq.${user.id}` : undefined
    const channel = supabase
      .channel("dashboard_live_sync")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tracker_expense",
          ...(filter ? { filter } : {}),
        },
        handleDataInvalidation
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "account_balance",
          ...(filter ? { filter } : {}),
        },
        handleDataInvalidation
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "budgets",
          ...(filter ? { filter } : {}),
        },
        handleDataInvalidation
      )
      .subscribe()

    window.addEventListener("veril_transaction_added", handleDataInvalidation)
    window.addEventListener("veril_transaction_updated", handleDataInvalidation)
    window.addEventListener("veril_transaction_deleted", handleDataInvalidation)
    window.addEventListener("veril_expenses_updated", handleDataInvalidation)
    window.addEventListener("veril_budget_updated", handleDataInvalidation)

    return () => {
      supabase.removeChannel(channel)
      window.removeEventListener("veril_transaction_added", handleDataInvalidation)
      window.removeEventListener("veril_transaction_updated", handleDataInvalidation)
      window.removeEventListener("veril_transaction_deleted", handleDataInvalidation)
      window.removeEventListener("veril_expenses_updated", handleDataInvalidation)
      window.removeEventListener("veril_budget_updated", handleDataInvalidation)
    }
  }, [router, user?.id])

  // Active cycle dates for dynamic budget resolution
  const cycleDate = currentCycle ? new Date(currentCycle.startDate) : new Date()
  const cycleMonth = cycleDate.getMonth() + 1
  const cycleYear = cycleDate.getFullYear()

  // Dynamic Spending by Category Calculation (sync'ed with active cycle budgets)
  const spendingByCategory = useMemo(() => categories.map(cat => {
    const spent = expenses
      .filter(exp => exp.category_id === cat.id && parseFloat(exp.amount) < 0)
      .reduce((sum, exp) => sum + Math.abs(parseFloat(exp.amount) || 0), 0)
    
    // Net pocket balance for bidirectional pocket (inflows > 0, outflows < 0)
    const netBalance = expenses
      .filter(exp => exp.category_id === cat.id)
      .reduce((sum, exp) => sum + (parseFloat(exp.amount) || 0), 0)
    
    // Find budget for this category for the active cycle's month/year, with fallback
    const cycleBudget = liveBudgets.find(b => b.category_id?.toString() === cat.id.toString() && b.month === cycleMonth && b.year === cycleYear)
    const fallbackBudget = liveBudgets.find(b => b.category_id?.toString() === cat.id.toString())
    const budget = cycleBudget || fallbackBudget
    const limit = budget ? parseFloat(budget.amount) : 0

    // Previous spend simulation
    const prevSpentAtPoint = previousExpenses
        .filter(e => e.category_id === cat.id && parseFloat(e.amount) < 0)
        .reduce((sum, exp) => sum + Math.abs(parseFloat(exp.amount) || 0), 0)
    
    return { 
        id: cat.id,
        name: cat.name, 
        value: spent,
        netBalance,
        limit, 
        color: cat.color || "#09090B",
        prevValue: prevSpentAtPoint 
    }
  }).filter(c => c.value > 0 || c.limit > 0 || c.netBalance !== 0).sort((a, b) => b.value - a.value), [categories, expenses, liveBudgets, cycleMonth, cycleYear, previousExpenses])

  // Total sum of category budgets configured for the cycle
  const totalCategoryBudgets = useMemo(() => {
    return spendingByCategory.reduce((sum, cat) => sum + (cat.limit || 0), 0)
  }, [spendingByCategory])

  // Dynamic Effective Monthly Spend Limit (matches category budget sum or profile fallback)
  const effectiveTargetSpend = useMemo(() => {
    if (spendLimitOverride !== undefined) return spendLimitOverride
    if (totalCategoryBudgets > 0) {
      return totalCategoryBudgets
    }
    return (profile?.target_monthly_spend ? parseFloat(profile.target_monthly_spend) : null) || targetMonthlySpend || 1500
  }, [spendLimitOverride, totalCategoryBudgets, profile?.target_monthly_spend, targetMonthlySpend])

  // Predictive Expert Data Analyst Daily Simulation
  const expertProjection = useMemo(() => {
    const past = allPastExpenses || previousExpenses || []
    return simulateExpertDailyProjection(
      past, 
      expenses, 
      currentCycle, 
      today, 
      daysElapsed, 
      totalDaysInCycle, 
      overrides, 
      decayWeight || 0.0462, 
      effectiveTargetSpend, 
      injectedStartBalance,
      radarDismissed
    )
  }, [allPastExpenses, previousExpenses, expenses, currentCycle, today, daysElapsed, totalDaysInCycle, overrides, decayWeight, effectiveTargetSpend, injectedStartBalance, radarDismissed])

  const projectedTotalOut = useMemo(() => {
    if (!isCurrentCycle) return totalOut
    return expertProjection.projectedTotalOut
  }, [expertProjection, totalOut, isCurrentCycle])

  const projectedTotalIn = useMemo(() => {
    if (!isCurrentCycle) return totalIn
    return expertProjection.projectedTotalIn
  }, [expertProjection, totalIn, isCurrentCycle])

  const halfLifeDays = useMemo(() => {
    const lambda = decayWeight || 0.0462
    return Math.round(Math.LN2 / Math.max(0.0001, lambda))
  }, [decayWeight])

  const onTrack = useMemo(() => {
    if (totalIn > 0) {
      return projectedTotalOut <= totalIn
    }
    const safeDaily = (effectiveTargetSpend || 1500) / Math.max(1, totalDaysInCycle)
    const currentBurn = expertProjection.currentDailyVariableBurn || expertProjection.blendedDailyBurn || 0
    return currentBurn <= safeDaily * 1.15
  }, [totalIn, projectedTotalOut, effectiveTargetSpend, totalDaysInCycle, expertProjection])

  // Velocity Calculation
  const timeProgress = Math.min(1, daysElapsed / totalDaysInCycle)
  const baseIncome = (currentCycle?.paycheckAmount && currentCycle.paycheckAmount > 0) ? currentCycle.paycheckAmount : 500
  const spendProgress = baseIncome > 0 ? totalOut / baseIncome : 0
  const velocity = timeProgress > 0 ? spendProgress / timeProgress : 0
  const estimatedFinalBalance = isCurrentCycle 
    ? (injectedStartBalance + projectedTotalIn - projectedTotalOut) 
    : cycleEndBalance

  const inflowPercent = (totalIn / Math.max(1, targetMonthlyIncome)) * 100
  const outflowPercent = (totalOut / Math.max(1, effectiveTargetSpend)) * 100
  const previousCycleEndBalance = useMemo(() => {
    if (cycles.length <= 1 || currentIndex >= cycles.length - 1) {
      return injectedStartBalance
    }
    const prevNetChange = previousExpenses.reduce((sum, tx) => sum + (parseFloat(tx.amount) || 0), 0)
    return previousStartBalance + prevNetChange
  }, [cycles, currentIndex, injectedStartBalance, previousStartBalance, previousExpenses])

  const delta = cycleEndBalance - previousCycleEndBalance



  const handleCycleSelect = (newCycleId: string) => {
    const targetIdx = cycles.findIndex(c => c.id === newCycleId)
    if (targetIdx !== -1 && targetIdx !== currentIndex) {
      setNavigationDirection(targetIdx > currentIndex ? 'prev' : 'next')
    }
    setSelectedCycleId(newCycleId)
    if (typeof window !== "undefined") {
      window.history.replaceState(null, '', `/?cycleId=${newCycleId}${cardId ? `&card=${cardId}` : ""}`)
    }
  }

  const navigateCycle = (direction: 'prev' | 'next') => {
    const nextIndex = direction === 'prev' ? currentIndex + 1 : currentIndex - 1
    if (cycles[nextIndex]) {
      handleCycleSelect(cycles[nextIndex].id)
    }
  }

  const openAudit = (id: string) => {
    setActiveTransactionId(id)
    setAuditPanelOpen(true)
  }

  const [activeTab, setActiveTab] = useState<'burn' | 'liquidity'>('liquidity')
  const [showGraphLock, setShowGraphLock] = useState(false)
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [modalOpen, setModalOpen] = useState(false)

  const [manualCategory, setManualCategory] = useState<string>("global")
  const [manualPercent, setManualPercent] = useState<string>("")
  const [manualDirection, setManualDirection] = useState<string>("decrease")
  const [manualReason, setManualReason] = useState<string>("")

  const saveOverrides = async (updatedList: any[]) => {
    localStorage.setItem("veril_cycle_overrides", JSON.stringify(updatedList))
    if (user) {
      try {
        await supabase
          .from("profiles")
          .update({ projection_overrides: updatedList })
          .eq("id", user.id)
        await refreshProfile()
      } catch (err) {
        console.error("Failed to sync overrides:", err)
      }
    }
    window.dispatchEvent(new Event("veril_overrides_updated"))
  }

  const clearAllOverrides = () => {
    saveOverrides([])
  }

  const deleteOverride = (targetIndexOrId: number | string) => {
    const existing = profile?.projection_overrides || JSON.parse(localStorage.getItem("veril_cycle_overrides") || "[]")
    const updated = existing.filter((o: any, idx: number) => {
      if (typeof targetIndexOrId === "number") {
        return idx !== targetIndexOrId
      }
      if (o.id && typeof targetIndexOrId === "string" && !targetIndexOrId.startsWith("cat_")) {
        return o.id !== targetIndexOrId
      }
      const num = parseInt(String(targetIndexOrId), 10)
      if (!isNaN(num) && String(num) === String(targetIndexOrId)) {
        return idx !== num
      }
      return o.categoryId !== targetIndexOrId
    })
    saveOverrides(updated)
  }

  const handleAddManualOverride = (e: React.FormEvent) => {
    e.preventDefault()
    let multiplier: number | null = 1.0
    let fixedDelta: number | null = null
    const val = parseFloat(manualPercent)

    if (manualDirection === "decrease") {
      if (isNaN(val) || val <= 0) return
      multiplier = Math.max(0, 1 - val / 100)
    } else if (manualDirection === "increase") {
      if (isNaN(val) || val <= 0) return
      multiplier = 1 + val / 100
    } else if (manualDirection === "fixed_reduction") {
      if (isNaN(val) || val <= 0) return
      fixedDelta = -Math.abs(val)
      multiplier = 1.0
    } else if (manualDirection === "fixed_increase") {
      if (isNaN(val) || val <= 0) return
      fixedDelta = Math.abs(val)
      multiplier = 1.0
    } else if (manualDirection === "freeze_category") {
      multiplier = 0.0
    }

    let categoryName = "Global"
    let categoryId: string | null = null

    if (manualCategory !== "global") {
      const cat = categories.find(c => c.id.toString() === manualCategory.toString())
      if (cat) {
        categoryId = cat.id.toString()
        categoryName = cat.name
      }
    }

    const newOverride = {
      id: `ov_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      categoryId,
      categoryName,
      multiplier,
      fixedDelta,
      reason: manualReason.trim() || (fixedDelta !== null ? (fixedDelta < 0 ? "Fixed Spend Reduction" : "Fixed Extra Spend") : manualDirection === "freeze_category" ? "Freeze Category Spend" : "Manual adjustment")
    }

    const existing = profile?.projection_overrides || JSON.parse(localStorage.getItem("veril_cycle_overrides") || "[]")
    const updated = [...existing, newOverride]

    saveOverrides(updated)

    setManualPercent("")
    setManualReason("")
  }

  const [selectedCategoryForGraph, setSelectedCategoryForGraph] = useState<any | null>(null)
  const [budgetGraphOpen, setBudgetGraphOpen] = useState(false)

  const categoryGraphData = useMemo(() => {
    if (!selectedCategoryForGraph) return []
    const dataPoints: any[] = []
    let cumulativeSpend = 0
    let cumulativeInflow = 0
    
    const cycleStart = new Date(currentCycle.startDate)
    for (let i = 0; i <= daysElapsed; i++) {
      const date = new Date(cycleStart)
      date.setDate(date.getDate() + i)
      const dateLabel = date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }).replace(/Sept/g, 'Sep')
      
      const dateEnd = new Date(date)
      dateEnd.setHours(23, 59, 59, 999)
      
      const dayTx = expenses.filter((e: any) => 
        e.category_id?.toString() === selectedCategoryForGraph.id?.toString() &&
        new Date(e.date) <= dateEnd && 
        new Date(e.date) > (i > 0 ? new Date(new Date(cycleStart).setDate(new Date(cycleStart).getDate() + i - 1)) : new Date(0))
      )
      
      const dayOut = dayTx.filter((e: any) => parseFloat(e.amount) < 0).reduce((sum: number, e: any) => sum + Math.abs(parseFloat(e.amount)), 0)
      const dayIn = dayTx.filter((e: any) => parseFloat(e.amount) > 0).reduce((sum: number, e: any) => sum + parseFloat(e.amount), 0)
      cumulativeSpend += dayOut
      cumulativeInflow += dayIn
      
      dataPoints.push({
        day: i,
        dateLabel,
        spend: cumulativeSpend,
        netProfitLoss: cumulativeInflow - cumulativeSpend,
        limit: selectedCategoryForGraph.limit
      })
    }
    return dataPoints
  }, [selectedCategoryForGraph, expenses, currentCycle.startDate, daysElapsed])

  const categoryXAxisTicks = useMemo(() => {
    if (!categoryGraphData || categoryGraphData.length === 0) return []
    const n = categoryGraphData.length
    if (n <= 4) {
      return categoryGraphData.map((d: any) => d.dateLabel)
    }

    const numMiddle = 2
    const step = (n - 1) / (numMiddle + 1)

    const tickIndices = [0]
    for (let k = 1; k <= numMiddle; k++) {
      const idx = Math.round(k * step)
      if (idx > 0 && idx < n - 1 && !tickIndices.includes(idx)) {
        tickIndices.push(idx)
      }
    }
    tickIndices.push(n - 1)

    return tickIndices.map((idx: number) => categoryGraphData[idx]?.dateLabel).filter(Boolean)
  }, [categoryGraphData])

  const categoryTransactions = useMemo(() => {
    if (!selectedCategoryForGraph) return []
    return expenses
      .filter((exp: any) => exp.category_id?.toString() === selectedCategoryForGraph.id?.toString())
      .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())
  }, [selectedCategoryForGraph, expenses])

  const zeroOffset = useMemo(() => {
    if (categoryGraphData.length === 0) return 0.5
    const values = categoryGraphData.map(d => d.netProfitLoss)
    const maxVal = Math.max(...values)
    const minVal = Math.min(...values)
    
    if (maxVal === minVal) return 0.5
    if (maxVal <= 0) return 0
    if (minVal >= 0) return 1
    
    return maxVal / (maxVal - minVal)
  }, [categoryGraphData])

  useEffect(() => {
    // For non-PRO users, always lock the graph once transactions exist
    if (!isPro) {
      setShowGraphLock(true)
      const dismissedUntil = localStorage.getItem('veril_pro_graph_dismissed_until')
      if (dismissedUntil) {
        const time = parseInt(dismissedUntil, 10)
        if (!isNaN(time) && Date.now() < time) {
          setViewMode('calendar')
        }
      }
    } else {
      setShowGraphLock(false)
    }
  }, [isPro])

  // Group expenses by date for calendar view
  const expensesByDate = useMemo(() => expenses.reduce((acc: any, exp) => {
    const date = new Date(exp.date).toDateString()
    if (!acc[date]) acc[date] = []
    acc[date].push(exp)
    return acc
  }, {}), [expenses])

  // GENERATE HYBRID DATA
  const hybridData = useMemo(() => Array.from({ length: totalDaysInCycle + 1 }, (_, i) => {
    const date = new Date(startDate)
    date.setDate(date.getDate() + i)
    const dateLabel = date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }).replace(/Sept/g, 'Sep')

    const isSameDay = date.toDateString() === today.toDateString()
    const isPastDay = date < today && !isSameDay

    let actualSpend: number | null = null
    let actualBalance: number | null = null
    if (isPastDay || isSameDay) {
        const dateEnd = new Date(date)
        dateEnd.setHours(23, 59, 59, 999)

        actualSpend = expenses
            .filter(e => new Date(e.date) <= dateEnd && parseFloat(e.amount) < 0)
            .reduce((sum, e) => sum + Math.abs(parseFloat(e.amount)), 0)
        
        actualBalance = injectedStartBalance + expenses
            .filter(e => new Date(e.date) <= dateEnd)
            .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0)
    }

    const theoretical = (totalIn / totalDaysInCycle) * i
    
    let projectionSpend = null
    let projectionBalance = null
    let optimisticSpend = null
    let optimisticBalance = null
    let pessimisticSpend = null
    let pessimisticBalance = null
    
    if (isCurrentCycle) {
        if (isPastDay) {
            projectionSpend = null
            projectionBalance = null
            optimisticSpend = null
            optimisticBalance = null
            pessimisticSpend = null
            pessimisticBalance = null
        } else if (isSameDay) {
            projectionSpend = actualSpend
            projectionBalance = actualBalance
            optimisticSpend = actualSpend
            optimisticBalance = actualBalance
            pessimisticSpend = actualSpend
            pessimisticBalance = actualBalance
        } else {
            projectionSpend = expertProjection.dailySpend[i]
            projectionBalance = injectedStartBalance + expertProjection.dailyInflow[i] - projectionSpend
            optimisticSpend = expertProjection.dailySpendOptimistic[i]
            optimisticBalance = injectedStartBalance + expertProjection.dailyInflow[i] - optimisticSpend
            pessimisticSpend = expertProjection.dailySpendPessimistic[i]
            pessimisticBalance = injectedStartBalance + expertProjection.dailyInflow[i] - pessimisticSpend
        }
    }

    const scheduledBills = expertProjection?.upcomingBills?.filter((b: any) => b.dayIndex === i) || []

    return {
      day: i,
      dateLabel,
      date: date.toISOString(),
      actualSpend,
      actualBalance,
      theoretical,
      projectionSpend,
      projectionBalance,
      optimisticSpend,
      optimisticBalance,
      pessimisticSpend,
      pessimisticBalance,
      scheduledBills
    }
  }), [totalDaysInCycle, startDate, today, expenses, injectedStartBalance, totalIn, isCurrentCycle, expertProjection])

  // Real-time Android Native Home Screen Widget Sync (deferred 650ms so native bridge never competes with 120fps view transitions)
  useEffect(() => {
    const timer = setTimeout(() => {
      const safeBurn = expertProjection.currentDailyVariableBurn || (daysElapsed > 0 ? (totalOut / daysElapsed) : 0)
      const surplus = (projectedTotalIn || totalIn) - projectedTotalOut
      
      // Extract trajectory points for native Canvas graph widgets
      const graphPoints = (hybridData || []).map((pt: any) => {
        if (pt.actualBalance !== null && pt.actualBalance !== undefined) return pt.actualBalance
        if (pt.projectionBalance !== null && pt.projectionBalance !== undefined) return pt.projectionBalance
        return 0
      })

      syncWidgetData({
        currencySymbol,
        safeDailyBurn: safeBurn,
        velocity: `${velocity.toFixed(2)}x ${onTrack ? "ON PACE" : "PACING FAST"}`,
        cyclePace: `Day ${daysElapsed}/${totalDaysInCycle} · ${surplus >= 0 ? "+" : ""}${currencySymbol}${surplus.toFixed(0)} Projected`,
        surplusText: `${surplus >= 0 ? "+" : ""}${currencySymbol}${surplus.toFixed(0)} Surplus`,
        statusText: `ONLINE · ${velocity.toFixed(2)}x`,
        cycleBalance: cycleEndBalance,
        cycleDaysInfo: `DAY ${daysElapsed}/${totalDaysInCycle}`,
        mainGraphPoints: JSON.stringify(graphPoints)
      })
    }, 650)

    return () => clearTimeout(timer)
  }, [currencySymbol, expertProjection, daysElapsed, totalDaysInCycle, totalOut, projectedTotalIn, totalIn, projectedTotalOut, velocity, onTrack, cycleEndBalance, hybridData])

  // GENERATE ALL-TIME CONTINUOUS HYBRID DATA — lazily computed only when All-Time tab is active
  const allTimeHybridData = useMemo(() => {
    if (viewMode !== 'all-time' || dataset.length === 0) return []
    const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

    // 1. Pre-parse & sort transactions once O(N log N)
    const txs = dataset
      .map((tx) => ({ ts: new Date(tx.date).getTime(), amt: parseFloat(tx.amount) || 0 }))
      .sort((a, b) => a.ts - b.ts)

    // 2. Prefix sums for O(1) range queries
    const nTx = txs.length
    const txPrefixNet = new Float64Array(nTx + 1)
    const txPrefixSpend = new Float64Array(nTx + 1)
    for (let k = 0; k < nTx; k++) {
      txPrefixNet[k + 1] = txPrefixNet[k] + txs[k].amt
      txPrefixSpend[k + 1] = txPrefixSpend[k] + (txs[k].amt < 0 ? -txs[k].amt : 0)
    }

    // 3. Pre-parse & sort balance snapshots ascending once
    const snaps = balances
      .map((b) => ({ ts: new Date(b.date).getTime(), amt: parseFloat(b.amount) || 0 }))
      .sort((a, b) => a.ts - b.ts)

    // For each snapshot s, find first tx index with tx.ts >= snap.ts (exact match with >= snapDate)
    const snapTxStartIdx = new Int32Array(snaps.length)
    let p = 0
    for (let s = 0; s < snaps.length; s++) {
      while (p < nTx && txs[p].ts < snaps[s].ts) p++
      snapTxStartIdx[s] = p
    }
    // For the very first snapshot, also find first tx index with tx.ts >= snaps[0].ts (same as snapTxStartIdx[0])
    const firstSnapBeforeIdx = snaps.length > 0 ? snapTxStartIdx[0] : 0

    const firstTxTs = txs[0].ts
    const firstBalanceTs = snaps.length > 0 ? snaps[0].ts : firstTxTs
    const globalStartDate = new Date(Math.min(firstTxTs, firstBalanceTs))
    globalStartDate.setHours(0, 0, 0, 0)

    const globalEndDate = new Date(today)
    globalEndDate.setHours(23, 59, 59, 999)

    const diffTime = Math.max(0, globalEndDate.getTime() - globalStartDate.getTime())
    const totalAllTimeDays = Math.max(1, Math.round(diffTime / (1000 * 60 * 60 * 24)))
    const isMultiYear = globalStartDate.getFullYear() !== globalEndDate.getFullYear()

    const points = new Array(totalAllTimeDays + 1)
    let txEndPtr = 0
    let snapPtr = -1

    for (let i = 0; i <= totalAllTimeDays; i++) {
      const d = new Date(globalStartDate)
      d.setDate(d.getDate() + i)
      const dEnd = new Date(d)
      dEnd.setHours(23, 59, 59, 999)
      const dEndTs = dEnd.getTime()

      const dayStr = String(d.getDate()).padStart(2, "0")
      const monStr = MONTHS_SHORT[d.getMonth()]
      const dateLabel = isMultiYear
        ? `${dayStr} ${monStr} ${String(d.getFullYear()).slice(-2)}`
        : `${dayStr} ${monStr}`

      while (txEndPtr < nTx && txs[txEndPtr].ts <= dEndTs) {
        txEndPtr++
      }
      while (snapPtr + 1 < snaps.length && snaps[snapPtr + 1].ts <= dEndTs) {
        snapPtr++
      }

      let runningBalance = 0
      if (snapPtr >= 0) {
        const txSum = txPrefixNet[txEndPtr] - txPrefixNet[snapTxStartIdx[snapPtr]]
        runningBalance = snaps[snapPtr].amt + txSum
      } else if (snaps.length > 0) {
        const txBetween = txPrefixNet[firstSnapBeforeIdx] - txPrefixNet[txEndPtr]
        runningBalance = snaps[0].amt - txBetween
      } else {
        runningBalance = txPrefixNet[txEndPtr]
      }

      points[i] = {
        day: i,
        dateLabel,
        date: d.toISOString(),
        actualBalance: runningBalance,
        actualSpend: txPrefixSpend[txEndPtr],
        projectionBalance: null,
        projectionSpend: null,
        optimisticBalance: null,
        optimisticSpend: null,
        pessimisticBalance: null,
        pessimisticSpend: null,
        theoretical: 0,
      }
    }

    return points
  }, [viewMode, dataset, balances, today])

  useEffect(() => {
    if (typeof window !== "undefined") {
      const topExpenses = expenses
        .filter(e => parseFloat(e.amount) < 0)
        .sort((a, b) => parseFloat(a.amount) - parseFloat(b.amount))
        .slice(0, 10)
        .map(e => ({ date: e.date, merchant: e.merchant, amount: e.amount, category_id: e.category_id }));

      const recentExpenses = [...expenses]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 10)
        .map(e => ({ date: e.date, merchant: e.merchant, amount: e.amount, category_id: e.category_id }));

      const unclassifiedCount = expenses.filter(e => !e.category_id || e.category_id === null).length;
      const daysRemaining = Math.max(1, totalDaysInCycle - daysElapsed);

      (window as any).__veril_cycle_telemetry = {
        totalIn,
        totalOut,
        currentBalance: cycleEndBalance,
        velocity,
        daysElapsed,
        daysRemaining,
        daysLeft: daysRemaining,
        totalDaysInCycle,
        spendingLimit: effectiveTargetSpend,
        categories: spendingByCategory.filter(c => c.value > 0).map(c => ({ name: c.name, value: c.value })),
        netDelta: totalIn - totalOut,
        unclassifiedCount,
        topExpenses,
        recentExpenses,
        projectedSurplus: projectedTotalIn - projectedTotalOut,
        projectedEndBalance: estimatedFinalBalance,
        dailyVariableBurn: daysElapsed > 0 ? parseFloat((cleanTotalOut / daysElapsed).toFixed(2)) : 0,
        actualDailyBurn: daysElapsed > 0 ? parseFloat((cleanTotalOut / daysElapsed).toFixed(2)) : 0,
        currentDailyVariableBurn: daysElapsed > 0 ? parseFloat((cleanTotalOut / daysElapsed).toFixed(2)) : 0,
        blendedDailyBurn: expertProjection.blendedDailyBurn || (daysElapsed > 0 ? parseFloat((cleanTotalOut / daysElapsed).toFixed(2)) : 0)
      };
      window.dispatchEvent(new Event("veril_telemetry_updated"));
    }
  }, [totalIn, totalOut, cleanTotalOut, cycleEndBalance, velocity, daysElapsed, totalDaysInCycle, effectiveTargetSpend, spendingByCategory, expenses, projectedTotalIn, projectedTotalOut, estimatedFinalBalance, expertProjection])

  const systemLogs = useMemo(() => {
    const logs = []
    let todayStr = new Date().toISOString().split('T')[0]
    let cycleStartStr = todayStr
    
    try {
      if (currentCycle?.startDate) {
        const d = new Date(currentCycle.startDate)
        if (!isNaN(d.getTime())) {
          cycleStartStr = d.toISOString().split('T')[0]
        }
      }
    } catch (e) {
      console.error("Invalid cycle start date", e)
    }
    
    // Core status
    logs.push({ date: cycleStartStr, type: "success", text: "System connection established" })
    logs.push({ date: cycleStartStr, type: "info", text: "Active cycle transactions synchronized" })
    
    // Velocity Alert
    if (velocity > 1.1) {
      logs.push({ date: todayStr, type: "warning", text: `Warning: Spending velocity exceeds threshold: ${velocity.toFixed(2)}x` })
    } else {
      logs.push({ date: todayStr, type: "info", text: `Normal: Spending velocity is stable at ${velocity.toFixed(2)}x` })
    }

    // Budget Limits
    spendingByCategory.forEach(cat => {
      if (cat.limit > 0) {
        const spent = cat.value
        const ratio = spent / cat.limit
        if (ratio >= 1.0) {
          logs.push({ date: todayStr, type: "error", text: `Budget Overrun: Exceeded limit for '${cat.name}'. Spent: ${currencySymbol}${spent.toFixed(2)} / ${currencySymbol}${cat.limit.toFixed(2)}.` })
        } else if (ratio >= 0.8) {
          logs.push({ date: todayStr, type: "warning", text: `Budget Warning: '${cat.name}' is ${(ratio * 100).toFixed(0)}% depleted. Spent: ${currencySymbol}${spent.toFixed(2)} / ${currencySymbol}${cat.limit.toFixed(2)}.` })
        }
      }
    })

    // Large transactions alert
    const largeExpenses = expenses.filter(e => parseFloat(e.amount.toString()) < -150)
    largeExpenses.forEach(tx => {
      let txDateStr = todayStr
      try {
        if (tx.date) {
          const d = new Date(tx.date)
          if (!isNaN(d.getTime())) {
            txDateStr = d.toISOString().split('T')[0]
          }
        }
      } catch (e) {
        console.error("Invalid transaction date", e)
      }
      logs.push({ date: txDateStr, type: "warning", text: `Alert: Large debit of ${currencySymbol}${Math.abs(parseFloat(tx.amount.toString())).toFixed(2)} recorded at '${tx.merchant}'.` })
    })

    // End-of-cycle projection warning
    if (estimatedFinalBalance < 0) {
      logs.push({ date: todayStr, type: "error", text: `Alert: End of cycle projection predicts deficit: ${currencySymbol}${estimatedFinalBalance.toFixed(2)}.` })
    } else if (estimatedFinalBalance < injectedStartBalance * 0.1) {
      logs.push({ date: todayStr, type: "warning", text: `Alert: End-cycle projection is low: ${currencySymbol}${estimatedFinalBalance.toFixed(2)}.` })
    }

    return logs
  }, [currentCycle, velocity, spendingByCategory, expenses, estimatedFinalBalance, injectedStartBalance, currencySymbol])

  const activeBudgets = useMemo(() => spendingByCategory.filter(c => c.limit > 0), [spendingByCategory])

  // Interactive "Can I Buy This?" What-If Runway Simulator state (0ms client simulation)
  const [isSimulating, setIsSimulating] = useState(false)
  const [simulatedImpulse, setSimulatedImpulse] = useState(0)

  const normalizedUpcomingBills = useMemo(() => {
    return (expertProjection.upcomingBills || []).map((b: any) => ({
      date: b.dateStr || b.date,
      merchant: b.merchant,
      amount: b.amount,
    }))
  }, [expertProjection.upcomingBills])

  const upcomingBillsByDateKey = useMemo(() => {
    const map: Record<string, { merchant: string; amount: number }[]> = {}
    for (const b of normalizedUpcomingBills) {
      if (!b.date) continue
      const key = b.date.slice(0, 10)
      if (!map[key]) map[key] = []
      map[key].push({ merchant: enrichMerchant(b.merchant).displayName, amount: Number(b.amount) || 0 })
    }
    return map
  }, [normalizedUpcomingBills])

  const cycleBriefing = useMemo(() => {
    return buildCycleBriefing({
      expenses,
      totalOut,
      totalIn,
      cleanTotalOut,
      daysElapsed,
      totalDaysInCycle,
      velocity,
      projectedSurplus: projectedTotalIn - projectedTotalOut,
      estimatedFinalBalance,
      effectiveTargetSpend,
      // What is on record today. The cycle-start balance is zero for anyone who joined mid-cycle.
      availableBalance: balances.length > 0 ? mainBalance(balances, dataset) : undefined,
      upcomingBills: normalizedUpcomingBills,
      topCategoryName: spendingByCategory[0]?.name,
      currencySymbol,
      isCurrentCycle,
      startDate,
      today,
    })
  }, [
    expenses, totalOut, totalIn, cleanTotalOut, daysElapsed, totalDaysInCycle,
    velocity, projectedTotalIn, projectedTotalOut, estimatedFinalBalance,
    effectiveTargetSpend, normalizedUpcomingBills, spendingByCategory, balances, dataset,
    currencySymbol, isCurrentCycle, startDate, today
  ])

  const categoryById = useMemo(() => {
    const map = new Map<string, any>()
    for (const c of categories) {
      map.set(String(c.id), c)
    }
    return map
  }, [categories])

  const groupedRecentExpenses = useMemo(() => {
    const groups: { dayKey: string; label: string; dayOut: number; items: any[] }[] = []
    const byKey = new Map<string, { dayKey: string; label: string; dayOut: number; items: any[] }>()
    for (const exp of expenses.slice(0, 12)) {
      const dayKey = typeof exp.date === "string" ? exp.date.slice(0, 10) : new Date(exp.date).toISOString().slice(0, 10)
      let grp = byKey.get(dayKey)
      if (!grp) {
        grp = { dayKey, label: formatDayGroupLabel(exp.date), dayOut: 0, items: [] }
        byKey.set(dayKey, grp)
        groups.push(grp)
      }
      const amt = parseFloat(exp.amount) || 0
      if (amt < 0) grp.dayOut += Math.abs(amt)
      grp.items.push(exp)
    }
    return groups
  }, [expenses])

  const cyclePacePct = useMemo(() => {
    return Math.min(100, Math.max(2, (daysElapsed / Math.max(1, totalDaysInCycle)) * 100))
  }, [daysElapsed, totalDaysInCycle])

  const simulatedSafeDaily = useMemo(() => {
    if (!isSimulating || simulatedImpulse <= 0) return null
    return Math.max(0, cycleBriefing.safeDailySpend - simulatedImpulse / Math.max(1, cycleBriefing.daysRemaining))
  }, [isSimulating, simulatedImpulse, cycleBriefing.safeDailySpend, cycleBriefing.daysRemaining])

  // Dynamic What-If risk tier (Emerald -> Amber -> Rose) + subtle haptic buzz on crossing into danger
  const whatIfRisk = useMemo<"safe" | "tight" | "danger">(() => {
    if (!isSimulating || simulatedImpulse <= 0) return "safe"
    const projEnd = estimatedFinalBalance - simulatedImpulse
    const safeDaily = simulatedSafeDaily ?? 0
    if (projEnd < 0 || safeDaily < 5) return "danger"
    if (safeDaily < 20) return "tight"
    return "safe"
  }, [isSimulating, simulatedImpulse, estimatedFinalBalance, simulatedSafeDaily])

  const prevWhatIfRiskRef = useRef<"safe" | "tight" | "danger">("safe")
  useEffect(() => {
    if (isSimulating && simulatedImpulse > 0 && whatIfRisk === "danger" && prevWhatIfRiskRef.current !== "danger") {
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(14)
        }
      } catch {}
    }
    prevWhatIfRiskRef.current = whatIfRisk
  }, [isSimulating, simulatedImpulse, whatIfRisk])

  // Memoize below-the-fold Budget Limits & Recent Activity so Cycle <-> All-Time,
  // Liquidity <-> Burn, and What-If scrubbing skip 100% of their DOM reconciliation.
  const budgetLimitsSection = useMemo(() => (
    <section className="space-y-4 sm:space-y-6 [content-visibility:auto] [contain-intrinsic-size:1px_300px]">
      <div className="flex items-center justify-between border-b border-foreground/10 pb-3 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-[10px] font-mono uppercase tracking-[0.16em] text-foreground font-bold shrink-0">Budget Limits</h2>
          {isCurrentCycle && activeBudgets.length > 0 && (
            <span className="text-[9px] font-mono text-muted-foreground truncate">
              · | = Day {daysElapsed} pace ({Math.round(cyclePacePct)}%)
            </span>
          )}
        </div>
        <span className="text-[10px] font-mono text-muted-foreground shrink-0">{activeBudgets.length} ACTIVE</span>
      </div>
      
      {activeBudgets.length === 0 ? (
        <div className="p-4 sm:p-5 rounded-[10px] surface-instrument flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-xs font-mono font-bold uppercase text-foreground">
              No Budget Limits Configured
            </h3>
            <p className="text-xs text-muted-foreground font-sans max-w-xl">
              Establish category spending caps for dining, transport, subscriptions, or leisure to track real-time capacity and surplus.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push('/budgets')}
            className="h-9 rounded-[7px] border-border bg-secondary/30 hover:bg-secondary text-foreground font-mono text-xs uppercase font-bold tracking-wider cursor-pointer shrink-0 self-start sm:self-auto flex items-center gap-1.5"
          >
            <Target className="h-3.5 w-3.5" /> Configure Budgets
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-4">
          {activeBudgets.map((cat) => {
            const netBalance = cat.netBalance !== undefined ? cat.netBalance : -cat.value
            const isProfitable = netBalance > 0
            const netSpent = netBalance < 0 ? Math.abs(netBalance) : 0

            const percentage = cat.limit > 0 ? (Math.abs(netBalance) / cat.limit) * 100 : 0
            const isOver = !isProfitable && netSpent > cat.limit && cat.limit > 0
            const isAheadOfPace = !isProfitable && !isOver && isCurrentCycle && percentage > cyclePacePct + 12

            return (
              <div 
                key={cat.name} 
                className="space-y-2.5 group cursor-pointer p-3.5 sm:p-4 rounded-[10px] surface-instrument hover:border-foreground/20 transition-colors active:scale-[0.992]" 
                onClick={() => {
                  setSelectedCategoryForGraph(cat)
                  setBudgetGraphOpen(true)
                }}
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: cat.color || "#888888" }} />
                      <span className="text-xs font-semibold tracking-tight text-foreground truncate">{cat.name}</span>
                    </div>
                    <span className={cn(
                      "text-[10px] font-mono block",
                      isProfitable
                        ? "text-emerald-500"
                        : isOver
                          ? "text-rose-400"
                          : isAheadOfPace
                            ? "text-amber-400"
                            : "text-muted-foreground"
                    )}>
                      {isProfitable 
                        ? `+${currencySymbol}${netBalance.toFixed(0)} net surplus` 
                        : isOver 
                          ? `${currencySymbol}${(netSpent - cat.limit).toFixed(0)} over limit` 
                          : `${currencySymbol}${(cat.limit - netSpent).toFixed(0)} left`
                      }
                    </span>
                  </div>
                  <div className="text-right space-y-0.5 shrink-0">
                    <div className={cn("text-xs font-mono font-bold num-tabular", isProfitable ? "text-emerald-500" : "text-foreground")}>
                      <PrivacyValue>
                        {isProfitable ? "+" : ""}{currencySymbol}{isProfitable ? Math.round(netBalance) : Math.round(netSpent)}
                      </PrivacyValue>
                      <span className="text-muted-foreground font-normal"> / {currencySymbol}{cat.limit.toFixed(0)}</span>
                    </div>
                    <p className="text-[9px] font-mono text-muted-foreground uppercase">
                      {isProfitable 
                        ? `+${percentage.toFixed(0)}%` 
                        : `${percentage.toFixed(0)}% used`
                      }
                    </p>
                  </div>
                </div>
                
                {/* Recessed Pace-Calibrated Gauge */}
                <div className="relative w-full h-2 rounded-full surface-well">
                  <div className="absolute inset-0 rounded-full overflow-hidden">
                    {isProfitable ? (
                      <div
                        className="h-full bg-emerald-500/85 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, percentage)}%` }}
                      />
                    ) : (
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-500",
                          isOver
                            ? "bg-rose-500"
                            : isAheadOfPace
                              ? "bg-amber-400/90"
                              : "bg-foreground/85"
                        )}
                        style={{ width: `${Math.min(100, percentage)}%` }}
                      />
                    )}
                  </div>
                  {/* Cycle Time-Pace Needle */}
                  {isCurrentCycle && !isProfitable && (
                    <div
                      title={`Cycle time pace: ${Math.round(cyclePacePct)}%`}
                      style={{ left: `${cyclePacePct}%` }}
                      className="absolute -top-1 -bottom-1 w-[2px] -translate-x-1/2 rounded-full bg-foreground/80 shadow-[0_0_6px_rgba(255,255,255,0.45)] z-10 pointer-events-none"
                    />
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  ), [activeBudgets, isCurrentCycle, daysElapsed, cyclePacePct, currencySymbol, router])

  const recentActivitySection = useMemo(() => (
    expenses.length === 0 ? (
      balances.length > 0 ? (
        <div className="p-4 sm:p-5 rounded-[10px] surface-instrument flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 bg-emerald-500 rounded-full inline-block shrink-0" />
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-foreground">
                Tracking Fresh From Today
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground font-sans leading-relaxed">
              Your starting balance is calibrated. Every purchase going forward automatically refines your daily burn curve.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              onClick={() => router.push('/expenses?action=add')}
              className="h-8 px-3 rounded-[7px] bg-foreground text-background hover:bg-foreground/90 font-mono text-[10px] uppercase font-bold tracking-wider cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="h-3 w-3" /> Add Expense
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push('/expenses?tab=ingest')}
              className="h-8 px-3 rounded-[7px] border-border bg-secondary/30 hover:bg-secondary text-foreground font-mono text-[10px] uppercase font-bold tracking-wider cursor-pointer flex items-center gap-1.5"
            >
              <Upload className="h-3 w-3" /> History (Opt.)
            </Button>
          </div>
        </div>
      ) : null
    ) : (
      <div className="space-y-4 [content-visibility:auto] [contain-intrinsic-size:1px_400px]">
        <div className="flex items-center justify-between border-b border-border/70 pb-3">
          <h3 className="text-[10px] font-mono uppercase tracking-[0.16em] text-foreground font-bold">Recent Activity</h3>
          <span className="text-[10px] font-mono text-muted-foreground uppercase">{expenses.length} in cycle</span>
        </div>

        <div className="space-y-4">
          {groupedRecentExpenses.map((group) => (
            <div key={group.dayKey} className="space-y-1.5">
              <div className="flex items-center justify-between px-1 text-[9px] font-mono uppercase tracking-wider text-muted-foreground">
                <span className="font-semibold text-foreground/75">{group.label}</span>
                {group.dayOut > 0 && (
                  <span>
                    <PrivacyValue>-{currencySymbol}{group.dayOut.toFixed(2)}</PrivacyValue>
                  </span>
                )}
              </div>
              <div className="rounded-[10px] surface-instrument divide-y divide-border/40 overflow-hidden">
                {group.items.map((exp) => {
                  const amt = parseFloat(exp.amount) || 0
                  const isIncome = amt > 0
                  const cat = exp.category_id ? categoryById.get(String(exp.category_id)) : null
                  const enriched = enrichMerchant(exp.merchant)

                  return (
                    <div
                      key={exp.id}
                      onClick={() => openAudit(exp.id)}
                      className="px-3.5 py-3 flex items-center justify-between gap-3 group hover:bg-foreground/[0.025] transition-colors cursor-pointer active:bg-foreground/[0.04]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MerchantTile
                          merchant={exp.merchant}
                          categoryColor={cat?.color}
                          isIncome={isIncome}
                          size="md"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[13px] font-medium text-foreground truncate tracking-tight">
                            {enriched.displayName}
                          </p>
                          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                            <span className="truncate">{cat?.name || "Uncategorized"}</span>
                            {exp.is_anomaly && (
                              <span className="px-1.5 py-0.2 rounded bg-amber-400/15 text-amber-400 font-mono text-[8px] uppercase">
                                One-off
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className={cn("shrink-0", isIncome ? "text-emerald-500" : "text-foreground")}>
                        <PrivacyValue>
                          <CurrencyFigure
                            amount={amt}
                            symbol={currencySymbol}
                            signed={isIncome}
                            size="sm"
                            className={isIncome ? "text-emerald-500" : "text-foreground"}
                          />
                        </PrivacyValue>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}

          <MagneticButton 
            variant="outline" 
            className="w-full rounded-[10px] text-[10px] font-mono uppercase tracking-[0.2em] py-3.5 opacity-75 hover:opacity-100 border border-border mt-2 bg-card/50 justify-center" 
            onClick={() => router.push('/expenses')}
          >
            Open Full Ledger <ArrowUpRight className="ml-2 h-3.5 w-3.5" />
          </MagneticButton>
        </div>
      </div>
    )
  ), [expenses.length, balances.length, groupedRecentExpenses, categoryById, currencySymbol, openAudit, router])

  return (
    <SwipeCycleWrapper
      cycles={cycles}
      currentCycleId={selectedCycleId}
      route="/"
      onCycleChange={handleCycleSelect}
      disabled={viewMode === 'all-time'}
    >
      <motion.div
        initial={{ opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="mx-auto max-w-[1500px] p-3.5 md:p-6 space-y-4 md:space-y-6 pb-36 md:pb-8 w-full"
      >
        {/* 1. Header — subtle cycle day progress integrated directly into the eyebrow */}
        <header className="flex items-center justify-between gap-4 pb-3 md:pb-4 relative border-b border-border">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[9px] md:text-[10px] font-mono font-bold tracking-[0.18em] uppercase text-muted-foreground flex-wrap">
              {viewMode === 'all-time' ? <Globe className="h-3.5 w-3.5 shrink-0" /> : <Home className="h-3.5 w-3.5 shrink-0" />}
              <span>
                {viewMode === 'all-time'
                  ? 'Global Financial History'
                  : isCurrentCycle
                    ? `Day ${Math.min(totalDaysInCycle, Math.max(1, daysElapsed))}/${totalDaysInCycle} · ${cycleBriefing.daysRemaining}d Left`
                    : 'Closed Paycheck Cycle'}
              </span>
            </div>
            {accountSwitcher}
            </div>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tighter uppercase leading-none break-words">
              {viewMode === 'all-time'
                ? 'All-Time'
                : (currentCycle?.label?.replace('Cycle: ', '') || 'Current Cycle').replace(' - ', ' – ')}
            </h1>
          </div>

          {cycles.length > 0 && viewMode !== 'all-time' && (
            <div className="hidden md:flex items-center border border-border ledger-border bg-card overflow-hidden shrink-0 font-mono">
              <button 
                onClick={() => navigateCycle('prev')} 
                disabled={currentIndex >= cycles.length - 1} 
                className="px-3.5 py-2 hover:bg-muted transition-colors disabled:opacity-40 border-r border-border cursor-pointer disabled:cursor-not-allowed"
                aria-label="Previous paycheck cycle"
              >
                <ChevronLeft className="h-3.5 w-3.5 text-foreground" />
              </button>
              <button 
                onClick={() => navigateCycle('next')} 
                disabled={currentIndex <= 0} 
                className="px-3.5 py-2 hover:bg-muted transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Next paycheck cycle"
              >
                <ChevronRight className="h-3.5 w-3.5 text-foreground" />
              </button>
            </div>
          )}
        </header>

        {!cardId && <SplitPrompt />}

        {/* Unnamed Bank Transaction Resolver & Push Alert Banner */}
        <div className="empty:hidden">
          <UnnamedTransactionResolver 
            expenses={expenses} 
            categories={categories} 
            onTransactionUpdated={(updatedTx) => {
              setLiveAllExpenses(prev => prev.map(item => String(item.id) === String(updatedTx.id) ? { ...item, ...updatedTx } : item))
            }}
          />
        </div>

        {/* 1-Tap Proactive Anomaly Check-in */}
        <div className="empty:hidden">
          <QuickAnomalyCheckIn
            expenses={expenses}
            categories={categories}
            currencySymbol={currencySymbol}
            isCurrentCycle={isCurrentCycle}
            onTransactionUpdated={(updatedTx) => {
              setLiveAllExpenses(prev => prev.map(item => String(item.id) === String(updatedTx.id) ? { ...item, ...updatedTx } : item))
            }}
          />
        </div>

        {/* Core Financial Path */}
            
        {/* 2. Trajectories */}
        <section className="space-y-3.5">
            <div className="flex flex-row items-center justify-between gap-2 md:gap-4 overflow-x-auto pb-0.5 scrollbar-hide w-full">
              {/* Left: Recessed Spring Segmented Control (smoothly cross-fades to label in Calendar view) */}
              <AnimatePresence mode="wait" initial={false}>
                {viewMode === 'calendar' ? (
                  <motion.div
                    key="cal-label"
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -6 }}
                    transition={{ duration: 0.34, ease: BLENDER_EASE }}
                    className="flex items-center gap-2 px-1 min-h-[40px]"
                  >
                    <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-muted-foreground font-semibold">
                      Cycle Calendar
                    </span>
                  </motion.div>
                ) : (
                  <motion.div
                    key="metric-toggle"
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -6 }}
                    transition={{ duration: 0.34, ease: BLENDER_EASE }}
                  >
                    <SegmentedControl
                      layoutId="dashMetricTab"
                      value={activeTab}
                      onChange={(val) => React.startTransition(() => setActiveTab(val))}
                      options={[
                        { value: "liquidity", label: "Liquidity" },
                        { value: "burn", label: "Burn" },
                      ]}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Right: Clean View Mode Switcher (async-decoupled 120fps pill) */}
              <div className="flex items-center shrink-0 ml-auto">
                <SegmentedControl
                  layoutId="dashViewMode"
                  value={viewMode}
                  onChange={(val) => {
                    React.startTransition(() => {
                      setViewMode(val)
                      if (val !== 'graph') {
                        setIsSimulating(false)
                        setSimulatedImpulse(0)
                      }
                    })
                    if (val === 'graph' || val === 'all-time') {
                      localStorage.removeItem('veril_pro_graph_dismissed_until')
                    }
                  }}
                  options={[
                    { value: "graph", label: "", ariaLabel: "Cycle Graph View", icon: <TrendingUp className="h-3.5 w-3.5" /> },
                    { value: "calendar", label: "", ariaLabel: "Calendar View", icon: <CalendarDays className="h-3.5 w-3.5" /> },
                    { value: "all-time", label: "", ariaLabel: "All-Time Global View", icon: <Globe className="h-3.5 w-3.5" /> },
                  ]}
                />
              </div>
            </div>

            {/* Compact 3-Column Single-Row Telemetry Strip (zero Shadow-DOM reflow during 120fps view transitions) */}
            <div className="grid grid-cols-3 divide-x divide-border/40 py-2.5 px-1 sm:px-4 rounded-[10px] surface-instrument font-mono w-full">
               <div className="flex flex-col sm:flex-row items-center sm:justify-start justify-center gap-0.5 sm:gap-1.5 px-1.5 min-w-0">
                 <span className="text-[8px] sm:text-[10px] text-muted-foreground uppercase tracking-wider truncate">
                   {viewMode === 'all-time'
                     ? "All-Time Net"
                     : isCurrentCycle
                       ? (simulatedSafeDaily !== null ? "What-If Safe" : "Safe Today")
                       : "Cycle Net"}
                 </span>
                 <span className={cn(
                   "text-[11px] sm:text-[10px] font-bold whitespace-nowrap num-tabular transition-colors duration-200",
                   viewMode === 'all-time'
                     ? (allTimeTotals.allNet >= 0 ? "text-emerald-500" : "text-destructive")
                     : isCurrentCycle
                       ? (simulatedSafeDaily !== null
                           ? (whatIfRisk === "safe" ? "text-emerald-500" : whatIfRisk === "danger" ? "text-rose-500" : "text-amber-500 dark:text-amber-300")
                           : "text-foreground")
                       : (delta >= 0 ? "text-emerald-500" : "text-destructive")
                 )}>
                   <PrivacyValue>
                     {(() => {
                       if (expenses.length === 0 && balances.length === 0) return "—"
                       const col1Val = viewMode === 'all-time'
                         ? allTimeTotals.allNet
                         : isCurrentCycle
                           ? (simulatedSafeDaily ?? cycleBriefing.safeDailySpend)
                           : delta
                       const isSigned = viewMode === 'all-time' || !isCurrentCycle
                       const prefix = col1Val < 0 ? `-${currencySymbol}` : (isSigned && col1Val >= 0 ? `+${currencySymbol}` : currencySymbol)
                       const suffix = viewMode !== 'all-time' && isCurrentCycle ? "/d" : ""
                       return `${prefix}${Math.abs(col1Val).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${suffix}`
                     })()}
                   </PrivacyValue>
                 </span>
               </div>
               <div className="flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1.5 min-w-0">
                  <span className="text-[8px] sm:text-[10px] text-muted-foreground uppercase tracking-wider truncate">
                    {viewMode === 'all-time' ? "Avg Out/Mo" : "Daily Burn"}
                  </span>
                  <span className="text-[11px] sm:text-[10px] font-bold text-foreground whitespace-nowrap num-tabular">
                    <PrivacyValue>
                      {expenses.length === 0 && balances.length === 0
                        ? "—"
                        : viewMode === 'all-time'
                          ? `${currencySymbol}${Math.round(allTimeTotals.allOut / Math.max(1, allTimeTotals.monthsElapsed)).toLocaleString("en-GB")}/mo`
                          : `${currencySymbol}${(cleanTotalOut / Math.max(1, daysElapsed)).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/d`}
                    </PrivacyValue>
                  </span>
               </div>
               <div className="flex flex-col sm:flex-row items-center sm:justify-end justify-center gap-0.5 sm:gap-1.5 px-1.5 min-w-0">
                  <span className="text-[8px] sm:text-[10px] text-muted-foreground uppercase tracking-wider truncate">
                    {viewMode === 'all-time' ? "Liquidity" : "Proj. Close"}
                  </span>
                  <span className={cn(
                    "text-[11px] sm:text-[10px] font-bold whitespace-nowrap num-tabular transition-colors duration-200",
                    expenses.length === 0 && balances.length === 0
                      ? "text-muted-foreground"
                      : viewMode === 'all-time'
                        ? (allTimeTotals.latestBalance >= 0 ? "text-emerald-500" : "text-destructive")
                        : (isSimulating && simulatedImpulse > 0)
                          ? (whatIfRisk === "safe" ? "text-emerald-500" : whatIfRisk === "danger" ? "text-rose-500" : "text-amber-500 dark:text-amber-300")
                          : (estimatedFinalBalance >= 0 ? "text-emerald-500" : "text-destructive")
                  )}>
                    <PrivacyValue>
                      {(() => {
                        if (expenses.length === 0 && balances.length === 0) return "—"
                        const col3Val = viewMode === 'all-time'
                          ? allTimeTotals.latestBalance
                          : (isSimulating && simulatedImpulse > 0 ? estimatedFinalBalance - simulatedImpulse : estimatedFinalBalance)
                        const prefix = col3Val < 0 ? `-${currencySymbol}` : `+${currencySymbol}`
                        return `${prefix}${Math.abs(col3Val).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      })()}
                    </PrivacyValue>
                  </span>
               </div>
            </div>
            
            {/* Chart Card */}
            <div className="flex flex-col">
              <div className="w-full rounded-[10px] surface-instrument relative overflow-hidden">
                <AnimatedHeight>
                  <div className={cn(
                    "w-full flex flex-col items-center justify-center transition-[padding] duration-300",
                    expenses.length === 0 && balances.length === 0
                      ? "p-4 sm:p-6"
                      : viewMode === 'calendar'
                        ? "p-2 sm:p-5"
                        : "min-h-[250px] md:min-h-[340px] p-3 sm:p-6"
                  )}>
                    {expenses.length === 0 && balances.length === 0 ? (
                      <div className="w-full max-w-lg mx-auto space-y-4 text-left">
                        <div className="space-y-1.5 border-b border-border/50 pb-3.5">
                          <h3 className="text-base sm:text-lg font-sans font-bold tracking-tight text-foreground">
                            See what you can safely spend today
                          </h3>
                          <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                            Drop a recent bank statement to detect your payday cycle, calculate your daily spending limit, and spot recurring subscriptions in seconds.
                          </p>
                        </div>

                        {/* Primary 60-second Aha Moment CTA */}
                        <button
                          type="button"
                          onClick={() => router.push('/expenses?tab=ingest')}
                          className="w-full p-3.5 sm:p-4 rounded-xl bg-foreground text-background hover:bg-foreground/90 transition-all cursor-pointer flex items-center justify-between gap-3 text-left group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-9 w-9 rounded-lg bg-background/15 flex items-center justify-center shrink-0">
                              <Upload className="h-4 w-4 text-background" />
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <span className="text-xs sm:text-sm font-sans font-bold block leading-tight">
                                Drop Bank Statement (PDF, CSV or TXT)
                              </span>
                              <span className="text-[11px] font-sans opacity-75 block leading-snug">
                                ~10 seconds · Auto-detects subscriptions & payday cycle
                              </span>
                            </div>
                          </div>
                          <ArrowUpRight className="h-4 w-4 shrink-0 opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                        </button>

                        {/* Secondary quick-start paths */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => router.push('/expenses?action=add')}
                            className="p-3 rounded-xl surface-well hover:border-foreground/30 transition-all cursor-pointer flex items-center gap-3 text-left group"
                          >
                            <div className="h-8 w-8 rounded-lg surface-elevated flex items-center justify-center shrink-0 group-hover:bg-foreground group-hover:text-background transition-colors">
                              <Plus className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-xs font-sans font-semibold text-foreground block leading-tight">
                                Add First Entry
                              </span>
                              <span className="text-[11px] text-muted-foreground font-sans block leading-snug mt-0.5">
                                Log balance or a quick expense
                              </span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSettingsActiveTab("phone")
                              setSettingsOpen(true)
                            }}
                            className="p-3 rounded-xl surface-well hover:border-foreground/30 transition-all cursor-pointer flex items-center gap-3 text-left group"
                          >
                            <div className="h-8 w-8 rounded-lg surface-elevated flex items-center justify-center shrink-0 group-hover:bg-foreground group-hover:text-background transition-colors">
                              <Smartphone className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-xs font-sans font-semibold text-foreground block leading-tight">
                                Auto-Capture on Phone
                              </span>
                              <span className="text-[11px] text-muted-foreground font-sans block leading-snug mt-0.5">
                                Track card alerts with zero bank logins
                              </span>
                            </div>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <AnimatePresence mode="wait" initial={false}>
                        {viewMode === 'graph' || viewMode === 'all-time' ? (
                          <motion.div
                            key="graph-stage"
                            initial={{ opacity: 0, scale: 0.985 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.985 }}
                            transition={{ duration: 0.36, ease: BLENDER_EASE }}
                            className="relative w-full"
                          >
                            {/* Discrete icon-only What-If trigger tucked in top-right of chart */}
                            <AnimatePresence>
                              {viewMode === 'graph' && isCurrentCycle && (
                                <motion.button
                                  key="sim-icon-trigger"
                                  type="button"
                                  initial={{ opacity: 0, scale: 0.9 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0, scale: 0.9 }}
                                  transition={{ duration: 0.3, ease: BLENDER_EASE }}
                                  onClick={() => {
                                    if (isSimulating) {
                                      setIsSimulating(false)
                                      setSimulatedImpulse(0)
                                    } else {
                                      setIsSimulating(true)
                                    }
                                  }}
                                  aria-label="Simulate purchase"
                                  title="Simulate purchase"
                                  className={cn(
                                    "absolute top-0 right-0 z-20 h-7 w-7 rounded-[7px] border flex items-center justify-center transition-all cursor-pointer active:scale-95",
                                    isSimulating
                                      ? "bg-amber-500/15 border-amber-500/40 text-amber-400"
                                      : "bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.08] text-muted-foreground/80 hover:text-foreground hover:bg-foreground/[0.08] dark:hover:bg-white/[0.08]"
                                  )}
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" />
                                </motion.button>
                              )}
                            </AnimatePresence>

                            <DashboardChart 
                              hybridData={viewMode === 'all-time' ? allTimeHybridData : hybridData} 
                              activeTab={activeTab} 
                              onDayClick={(dateStr) => {
                                setSelectedDate(new Date(dateStr))
                                setModalOpen(true)
                              }}
                              isPro={isPro}
                              targetMonthlyIncome={(profile?.target_monthly_income ? parseFloat(profile.target_monthly_income) : null) || targetMonthlyIncome || 2500}
                              targetMonthlySpend={effectiveTargetSpend}
                              simulatedImpulse={isSimulating && viewMode === 'graph' ? simulatedImpulse : 0}
                              simulatedRisk={whatIfRisk}
                            />

                            {/* Hydraulically Collapsible What-If Scrubber (only visible when toggled via icon) */}
                            <CollapsibleSection open={viewMode === 'graph' && isCurrentCycle && isSimulating}>
                              <ImpulseSimulatorStrip
                                amount={simulatedImpulse}
                                onChange={setSimulatedImpulse}
                                currencySymbol={currencySymbol}
                                risk={whatIfRisk}
                                onClose={() => {
                                  setIsSimulating(false)
                                  setSimulatedImpulse(0)
                                }}
                              />
                            </CollapsibleSection>

                            {!isLoading && !isPro && showGraphLock && (
                              <div className="absolute inset-0 z-30 bg-background/95 backdrop-blur-md flex flex-col items-center justify-center p-4 text-center rounded-[10px]">
                                <div className="max-w-md w-full space-y-3">
                                  <ProLockOverlay 
                                    title="ADVANCED PROJECTION ENGINE"
                                    description="Upgrade to Veril PRO to unlock daily recency-decay cash flow forecasting, Monte Carlo simulation paths, and custom AI overrides."
                                    className="w-full shadow-2xl border border-emerald-500/30"
                                  />
                                  <Button 
                                    type="button"
                                    onClick={() => {
                                      setViewMode('calendar')
                                      localStorage.setItem('veril_pro_graph_dismissed_until', (Date.now() + 3 * 60 * 60 * 1000).toString())
                                    }}
                                    variant="outline"
                                    className="w-full h-9 rounded-[8px] border-border hover:bg-secondary/40 text-muted-foreground font-mono text-[9px] uppercase font-bold tracking-wider cursor-pointer"
                                  >
                                    Dismiss (Calendar View)
                                  </Button>
                                </div>
                              </div>
                            )}
                          </motion.div>
                        ) : (
                          <motion.div
                            key="calendar-stage"
                            initial={{ opacity: 0, scale: 0.985 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.985 }}
                            transition={{ duration: 0.38, ease: BLENDER_EASE }}
                            className="w-full"
                          >
                            <div className="w-full grid grid-cols-7 rounded-[8px] overflow-hidden border border-border/60 bg-card/20">
                              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
                                <div key={day} className="p-1.5 sm:p-2 border-r last:border-r-0 border-b border-border/60 text-center bg-secondary/25 font-mono font-bold text-[8.5px] sm:text-[9px] uppercase tracking-wider text-muted-foreground">{day}</div>
                              ))}
                              {Array.from({ length: totalDaysInCycle + 1 }, (_, i) => {
                                const date = new Date(startDate)
                                date.setDate(date.getDate() + i)
                                const dateStr = date.toDateString()
                                const isoKey = date.toISOString().slice(0, 10)
                                const scheduledDayBills = upcomingBillsByDateKey[isoKey] || []
                                const scheduledTotal = scheduledDayBills.reduce((s, b) => s + b.amount, 0)
                                const dayExpenses = expensesByDate[dateStr] || []
                                const dayOut = dayExpenses.filter((e: any) => parseFloat(e.amount) < 0).reduce((sum: number, e: any) => sum + Math.abs(parseFloat(e.amount)), 0)
                                const dayIn = dayExpenses.filter((e: any) => parseFloat(e.amount) > 0).reduce((sum: number, e: any) => sum + parseFloat(e.amount), 0)
                                const netDay = dayIn - dayOut
                                
                                const isFirst = i === 0
                                const dayOfWeek = date.getDay()
                                const adjustedDayOfWeek = dayOfWeek === 0 ? 6 : dayOfWeek - 1
                                
                                const cells = []
                                if (isFirst) {
                                    for (let j = 0; j < adjustedDayOfWeek; j++) {
                                        cells.push(<div key={`empty-${j}`} className="border-r border-b border-border/50 bg-secondary/5 h-16 sm:h-20 md:h-24" />)
                                    }
                                }

                                cells.push(
                                    <div 
                                      key={i} 
                                      onClick={() => {
                                        setSelectedDate(date)
                                        setModalOpen(true)
                                      }}
                                      className={cn(
                                        "border-r border-b border-border/50 h-16 sm:h-20 md:h-24 p-1 sm:p-2 relative group hover:bg-secondary/30 transition-colors cursor-pointer select-none overflow-hidden", 
                                        date.toDateString() === today.toDateString() ? "bg-foreground/[0.07]" : "bg-card/40",
                                        netDay > 0 && "bg-emerald-500/[0.03]",
                                        netDay < 0 && "bg-destructive/[0.03]"
                                    )}>
                                        {netDay !== 0 && (
                                            <div className={cn(
                                                "absolute top-0 left-0 w-full h-0.5 opacity-50",
                                                netDay > 0 ? "bg-emerald-500" : "bg-destructive"
                                            )} />
                                        )}
                                        <span className="text-[9px] sm:text-[10px] font-mono text-muted-foreground leading-none">{date.getUTCDate()}</span>
                                        {dayExpenses.length > 0 && (
                                            <div className="mt-1 space-y-0.5">
                                                {dayIn > 0 && (
                                                    <div className="text-[7.5px] sm:text-[8.5px] font-mono text-emerald-500 tabular-nums tracking-tighter truncate font-semibold">+{currencySymbol}{dayIn.toFixed(0)}</div>
                                                )}
                                                {dayOut > 0 && (
                                                    <div className="text-[7.5px] sm:text-[8.5px] font-mono text-muted-foreground tabular-nums tracking-tighter truncate">-{currencySymbol}{dayOut.toFixed(0)}</div>
                                                )}
                                            </div>
                                        )}
                                        {scheduledTotal > 0 && dayExpenses.length === 0 && (
                                            <div
                                              title={scheduledDayBills.map(b => `${b.merchant}: -${currencySymbol}${b.amount.toFixed(2)}`).join("\n")}
                                              className="mt-1 text-[7.5px] sm:text-[8.5px] font-mono tabular-nums tracking-tighter text-center leading-none text-rose-400/90 border border-dashed border-rose-500/40 rounded px-0.5 py-0.5 bg-rose-500/[0.06] whitespace-nowrap"
                                            >
                                              -{currencySymbol}{scheduledTotal.toFixed(0)}
                                            </div>
                                        )}
                                    </div>
                                )
                                return cells
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    )}
                  </div>
                </AnimatedHeight>
              </div>
            </div>
          </section>

          {/* 3. Asymmetric Hero Bento (Hero Liquidity + Stacked Cashflow Proportion Beam) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Hero Liquidity Plaque (7 cols on desktop) */}
            <Tilt className="lg:col-span-7 p-4 md:p-5 space-y-3 relative overflow-hidden flex flex-col justify-between glow-card">
              <ClippedCircle />
              <div className="flex items-start justify-between gap-2 z-10">
                <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-muted-foreground">
                  {viewMode === 'all-time' ? "Current Position" : "Liquidity Position"}
                </span>
                <span className="text-[9px] font-mono text-muted-foreground/70 uppercase">
                  {viewMode === 'all-time' ? `${dataset.length} Transactions` : `${expenses.length} ${expenses.length === 1 ? "Entry" : "Entries"} · ${cycleBriefing.cleanDaysCount} Clean ${cycleBriefing.cleanDaysCount === 1 ? "Day" : "Days"}`}
                </span>
              </div>

              <div className="py-1 z-10">
                <PrivacyValue>
                  <CurrencyFigure
                    amount={viewMode === 'all-time' ? allTimeTotals.latestBalance : cycleEndBalance}
                    symbol={currencySymbol}
                    size="hero"
                    animate
                    className="text-foreground"
                  />
                </PrivacyValue>
              </div>

              <div className="space-y-2.5 z-10 pt-1">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className={cn(
                    "font-semibold",
                    (viewMode === 'all-time' ? allTimeTotals.allNet >= 0 : delta >= 0)
                      ? "text-emerald-500"
                      : "text-destructive"
                  )}>
                    <PrivacyValue>
                      {viewMode === 'all-time'
                        ? `All-Time Net: ${allTimeTotals.allNet >= 0 ? "+" : "-"}${currencySymbol}${Math.abs(allTimeTotals.allNet).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        : `Cycle Net: ${delta >= 0 ? "+" : "-"}${currencySymbol}${Math.abs(delta).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </PrivacyValue>
                  </span>
                  <span className="text-muted-foreground num-tabular">
                    {viewMode === 'all-time'
                      ? `${allTimeTotals.monthsElapsed} mo tracked`
                      : `Pace: ${velocity.toFixed(2)}x`}
                  </span>
                </div>
                {/* Cashflow Proportion Beam (Inflow retained vs Outflow consumed) */}
                {(() => {
                  const refIn = viewMode === 'all-time' ? allTimeTotals.allIn : totalIn
                  const refOut = viewMode === 'all-time' ? allTimeTotals.allOut : totalOut
                  const denom = Math.max(1, refIn, refOut)
                  const outShare = Math.min(100, Math.round((refOut / denom) * 100))
                  return (
                    <div className="w-full h-1.5 rounded-full surface-well overflow-hidden flex">
                      <div
                        className={cn(
                          "h-full transition-all duration-700 ease-out",
                          refOut > refIn ? "bg-rose-500/85" : "bg-foreground/85"
                        )}
                        style={{ width: `${outShare}%` }}
                      />
                      {refIn > refOut && (
                        <div className="h-full bg-emerald-500/45 flex-1" />
                      )}
                    </div>
                  )
                })()}
              </div>
            </Tilt>

            {/* Stacked Inflow + Outflow Ratio Modules (5 cols on desktop, 2 cols side-by-side on mobile) */}
            <div className="lg:col-span-5 grid grid-cols-2 lg:grid-cols-1 gap-3.5 sm:gap-4">
              <Tilt className="p-4 md:p-5 space-y-2 relative overflow-hidden flex flex-col justify-between glow-card">
                <ClippedCircle />
                <div className="flex items-center justify-between gap-2 z-10">
                  <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-muted-foreground">
                    {viewMode === 'all-time' ? "All-Time Inflow" : "Total Inflow"}
                  </span>
                </div>
                <div className="z-10">
                  <PrivacyValue>
                    <CurrencyFigure
                      amount={viewMode === 'all-time' ? allTimeTotals.allIn : totalIn}
                      symbol={currencySymbol}
                      size="lg"
                      animate
                      className="text-emerald-500"
                    />
                  </PrivacyValue>
                </div>
                <div className="space-y-1.5 z-10">
                  <div className="w-full h-1 rounded-full surface-well overflow-hidden">
                    <div
                      className="h-full bg-emerald-500/65 transition-all duration-700 ease-out"
                      style={{ width: `${viewMode === 'all-time' ? 100 : Math.min(100, inflowPercent)}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-muted-foreground block truncate">
                    {viewMode === 'all-time'
                      ? `Avg ${currencySymbol}${Math.round(allTimeTotals.allIn / Math.max(1, allTimeTotals.monthsElapsed)).toLocaleString("en-GB")}/mo`
                      : `${inflowPercent.toFixed(0)}% of ${currencySymbol}${targetMonthlyIncome.toLocaleString("en-GB", { maximumFractionDigits: 0 })} target`}
                  </span>
                </div>
              </Tilt>

              <Tilt className="p-4 md:p-5 space-y-2 relative overflow-hidden flex flex-col justify-between glow-card">
                <ClippedCircle />
                <div className="flex items-center justify-between gap-2 z-10">
                  <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-muted-foreground">
                    {viewMode === 'all-time' ? "All-Time Outflow" : "Total Outflow"}
                  </span>
                </div>
                <div className="z-10">
                  <PrivacyValue>
                    <CurrencyFigure
                      amount={viewMode === 'all-time' ? allTimeTotals.allOut : totalOut}
                      symbol={currencySymbol}
                      size="lg"
                      animate
                      className="text-foreground"
                    />
                  </PrivacyValue>
                </div>
                <div className="space-y-1.5 z-10">
                  <div className="w-full h-1 rounded-full surface-well overflow-hidden">
                    <div
                      className={cn(
                        "h-full transition-all duration-700 ease-out",
                        viewMode !== 'all-time' && outflowPercent > 100 ? "bg-rose-500" : "bg-foreground/85"
                      )}
                      style={{ width: `${viewMode === 'all-time' ? 100 : Math.min(100, outflowPercent)}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-muted-foreground block truncate">
                    {viewMode === 'all-time'
                      ? `Avg ${currencySymbol}${Math.round(allTimeTotals.allOut / Math.max(1, allTimeTotals.monthsElapsed)).toLocaleString("en-GB")}/mo`
                      : `${outflowPercent.toFixed(0)}% of ${currencySymbol}${effectiveTargetSpend.toLocaleString("en-GB", { maximumFractionDigits: 0 })} limit`}
                  </span>
                </div>
              </Tilt>
            </div>
          </div>

          {/* 4. Pace-Calibrated Budget Gauges (memoized) */}
          {budgetLimitsSection}

          {/* 5. Logs & Archive Grid / First-Time Empty State (memoized) */}
          {recentActivitySection}

      {/* Clean Minimal App Footer */}
      <footer className="w-full border-t border-border/40 py-4 mt-4 relative z-10 font-mono text-[10px] text-muted-foreground space-y-2.5">
        <div className="mx-auto max-w-[1500px] px-4 md:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-foreground/80">
            <span className="font-bold uppercase tracking-wider text-foreground">VERIL</span>
            <span className="opacity-40">•</span>
            <span className="uppercase tracking-widest text-[9px]">Payday-Cycle Personal Finance</span>
          </div>

          <div className="flex items-center gap-4 uppercase tracking-wider text-[9px]">
            <Link href="/terms" className="hover:text-foreground transition-colors">
              Terms of Service
            </Link>
            <span className="opacity-40">•</span>
            <Link href="/privacy" className="hover:text-foreground transition-colors">
              Privacy Policy
            </Link>
          </div>
        </div>
        <div className="mx-auto max-w-[1500px] px-4 md:px-8 text-center sm:text-left text-[9px] text-muted-foreground/60 leading-relaxed font-sans">
          Veril is personal financial simulation software and not a registered investment advisor, broker, or banking institution. Projections are mathematical estimates.
        </div>
      </footer>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="bg-popover dark:bg-[#101015] border border-border dark:border-white/[0.12] rounded-2xl p-5 sm:p-6 font-mono text-xs w-[94vw] md:max-w-3xl max-h-[85dvh] overflow-y-auto shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]">
          <DialogHeader className="border-b border-border dark:border-white/[0.08] pb-4 mb-4">
            <DialogTitle className="text-xs uppercase tracking-widest font-mono text-foreground flex items-center gap-2 pr-8">
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
              <span>Transactions: {selectedDate?.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
            </DialogTitle>
            <DialogDescription className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">
              Temporal Audit Trace for Selected Day
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {selectedDate && (expensesByDate[selectedDate.toDateString()] || []).length === 0 ? (
              <div className="text-center py-8 text-muted-foreground opacity-60">
                NO TRANSACTIONS RECORDED FOR THIS DAY
              </div>
            ) : (
              <div className="surface-instrument rounded-[10px] overflow-hidden">
                <table className="w-full text-[11px] md:text-xs">
                  <thead className="bg-foreground/[0.03] dark:bg-white/[0.03] border-b border-border dark:border-white/[0.08]">
                    <tr className="text-left font-mono font-bold uppercase tracking-wider text-muted-foreground text-[10px]">
                      <th className="p-3">Merchant</th>
                      <th className="p-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border dark:divide-white/[0.06]">
                    {selectedDate && (expensesByDate[selectedDate.toDateString()] || []).map((tx: any, idx: number) => {
                      const amountVal = parseFloat(tx.amount)
                      const isInc = amountVal > 0
                      return (
                        <tr 
                          key={tx.id || idx} 
                          onClick={() => {
                            setModalOpen(false)
                            openAudit(tx.id)
                          }}
                          className="hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                        >
                          <td className="p-3 font-medium text-foreground max-w-[180px] sm:max-w-xs truncate" title={tx.merchant}>
                            {tx.merchant}
                          </td>
                          <td className={cn(
                            "p-3 text-right font-bold font-mono num-tabular",
                            isInc ? "text-emerald-500" : "text-foreground"
                          )}>
                            <PrivacyValue>
                              {isInc ? "+" : "-"}{currencySymbol}{Math.abs(amountVal).toFixed(2)}
                            </PrivacyValue>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={budgetGraphOpen} onOpenChange={setBudgetGraphOpen}>
        <DialogContent className="bg-popover dark:bg-[#101015] border border-border dark:border-white/[0.12] rounded-2xl p-5 sm:p-6 font-mono text-xs w-[94vw] md:max-w-5xl max-h-[85dvh] overflow-y-auto shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]">
          <DialogHeader className="border-b border-border dark:border-white/[0.08] pb-4 mb-4">
            <DialogTitle className="text-xs uppercase tracking-widest font-mono text-foreground flex items-center gap-2 pr-8">
              {selectedCategoryForGraph?.color && (
                <div className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: selectedCategoryForGraph.color }} />
              )}
              <span>Category Audit: {selectedCategoryForGraph?.name}</span>
            </DialogTitle>
            <DialogDescription className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground">
              Cumulative Cycle Spend Curve Analysis
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 surface-instrument rounded-[10px] p-4">
              <div className="space-y-1">
                <span className="text-[8.5px] font-mono text-muted-foreground uppercase">Budget Limit</span>
                <p className="text-xs font-bold font-mono text-foreground num-tabular">
                  {currencySymbol}{selectedCategoryForGraph?.limit?.toFixed(2) || "0.00"}
                </p>
              </div>
              <div className="space-y-1">
                <span className="text-[8.5px] font-mono text-muted-foreground uppercase">Current Spend</span>
                <p className="text-xs font-bold font-mono text-foreground num-tabular">
                  {currencySymbol}{categoryGraphData[categoryGraphData.length - 1]?.spend?.toFixed(2) || "0.00"}
                </p>
              </div>
              <div className="space-y-1 col-span-2 sm:col-span-1">
                <span className="text-[8.5px] font-mono text-muted-foreground uppercase">Status</span>
                <p className={cn(
                  "text-xs font-bold font-mono uppercase",
                  (categoryGraphData[categoryGraphData.length - 1]?.spend || 0) > (selectedCategoryForGraph?.limit || 0)
                    ? "text-destructive"
                    : "text-emerald-500"
                )}>
                  {(categoryGraphData[categoryGraphData.length - 1]?.spend || 0) > (selectedCategoryForGraph?.limit || 0)
                    ? "LIMIT EXCEEDED"
                    : "UNDER LIMIT"}
                </p>
              </div>
            </div>

            <div 
              ref={dashboardChartRef}
              onPointerDown={() => setIsDashboardTooltipDismissed(false)}
              onTouchStart={() => setIsDashboardTooltipDismissed(false)}
              className="h-[220px] md:h-[380px] w-full surface-well rounded-[10px] border border-border dark:border-white/[0.08] p-2.5 cursor-pointer"
            >
              <ResponsiveContainer width="100%" height="100%">
                <RechartsAreaChart data={categoryGraphData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                  <defs>
                    <linearGradient id="categoryActiveGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--foreground)" stopOpacity={0.15}/>
                      <stop offset="95%" stopColor="var(--foreground)" stopOpacity={0.0}/>
                    </linearGradient>
                    <linearGradient id="categoryProfitGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset={zeroOffset} stopColor="#10b981" stopOpacity={0.15}/>
                      <stop offset={zeroOffset} stopColor="#ef4444" stopOpacity={0.15}/>
                    </linearGradient>
                    <linearGradient id="categoryStrokeGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset={zeroOffset} stopColor="#10b981" stopOpacity={1}/>
                      <stop offset={zeroOffset} stopColor="#ef4444" stopOpacity={1}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                  <XAxis 
                    dataKey="dateLabel" 
                    ticks={categoryXAxisTicks}
                    interval={0}
                    axisLine={false} 
                    tickLine={false} 
                    style={{ fontSize: '9px', fontFamily: 'var(--font-geist-mono)', fill: '#86868B' }} 
                    dy={5} 
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    style={{ fontSize: '9px', fontFamily: 'var(--font-geist-mono)', fill: '#86868B' }} 
                    tickFormatter={(val) => `${currencySymbol}${Math.round(val)}`} 
                  />
                  <RechartsTooltip 
                    cursor={isDashboardTooltipDismissed ? false : { stroke: 'var(--border)', strokeWidth: 1 }}
                    position={{ x: 0, y: 0 }}
                    wrapperStyle={{ pointerEvents: "none", zIndex: 40, width: "100%", height: "100%", left: 0, top: 0, border: "none", outline: "none", boxShadow: "none" }}
                    content={({ active, payload, label, coordinate, viewBox }: any) => {
                      if (!isDashboardTooltipDismissed && active && payload && payload.length) {
                        const data = payload[0].payload
                        const chartWidth = viewBox?.width || 360
                        const isRightHalf = coordinate?.x != null ? coordinate.x > chartWidth / 2 : false

                        return (
                          <div className="relative w-full h-full pointer-events-none">
                            <motion.div
                              layout
                              initial={{ opacity: 0, scale: 0.94, y: -4 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.94, y: -4 }}
                              transition={{
                                layout: { type: "spring", stiffness: 320, damping: 28, mass: 0.65 },
                                opacity: { duration: 0.15 },
                                scale: { duration: 0.15 },
                              }}
                              className={cn(
                                "absolute top-2.5 z-50 pointer-events-none select-none",
                                isRightHalf ? "left-2.5 sm:left-3.5" : "right-2.5 sm:right-3.5",
                                "w-[170px] sm:w-[190px] bg-card/90 backdrop-blur-xl border border-border/80 ledger-border shadow-[0_12px_32px_rgba(0,0,0,0.5)] p-2.5 sm:p-3 font-mono text-[8.5px] sm:text-[9px] space-y-1.5 sm:space-y-2 overflow-hidden"
                              )}
                            >
                              <div className="absolute inset-0 bg-gradient-to-b from-white/[0.03] to-transparent pointer-events-none" />

                              <p className="font-bold border-b border-border/70 pb-1 uppercase tracking-wider text-muted-foreground relative z-10">{label}</p>
                              <div className="space-y-1 relative z-10">
                                <p className="flex justify-between items-center gap-2 uppercase">
                                  <span>Cumulative Spent:</span> 
                                  <span className="font-bold text-foreground shrink-0 whitespace-nowrap">{currencySymbol}{data.spend.toFixed(2)}</span>
                                </p>
                                <p className="flex justify-between items-center gap-2 uppercase text-emerald-500 font-semibold">
                                  <span>Net Position:</span> 
                                  <span className={cn("shrink-0 whitespace-nowrap font-bold", data.netProfitLoss >= 0 ? "text-emerald-500" : "text-destructive")}>
                                    {data.netProfitLoss >= 0 ? "+" : ""}{currencySymbol}{data.netProfitLoss.toFixed(2)}
                                  </span>
                                </p>
                                <p className="flex justify-between items-center gap-2 opacity-60 uppercase text-[8px] pt-1 border-t border-border/40">
                                  <span>Budget Limit:</span> 
                                  <span className="shrink-0 whitespace-nowrap">{currencySymbol}{data.limit.toFixed(2)}</span>
                                </p>
                              </div>
                            </motion.div>
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                  <ReferenceLine y={0} stroke="var(--border)" strokeWidth={1} strokeDasharray="3 3" />
                  <RechartsArea 
                    type={chartCurve} 
                    dataKey="spend" 
                    stroke="var(--foreground)" 
                    strokeWidth={2} 
                    fill="url(#categoryActiveGradient)" 
                    fillOpacity={1} 
                    connectNulls={true}
                    name="Cumulative Spent"
                  />
                  <RechartsArea 
                    type={chartCurve} 
                    dataKey="netProfitLoss" 
                    stroke="url(#categoryStrokeGradient)" 
                    strokeWidth={2} 
                    fill="url(#categoryProfitGradient)" 
                    fillOpacity={1} 
                    connectNulls={true}
                    name="Net Position"
                  />
                </RechartsAreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      </motion.div>

      {/* Mobile sticky cycle nav bar (glides smoothly away in all-time view) */}
      <CycleMobileBar
        cycles={cycles}
        currentCycleId={selectedCycleId}
        route="/"
        onCycleChange={handleCycleSelect}
        visible={viewMode !== 'all-time'}
      />
    </SwipeCycleWrapper>
  )
}
