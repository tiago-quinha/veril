"use client"

import { limitFor } from "@/lib/budget-limits"
import { useState, useEffect, useTransition, useMemo } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence, useDragControls } from "framer-motion"
import { useRouter, useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useCycleSwipe } from "@/hooks/useCycleSwipe"
import { CycleMobileBar } from "@/components/ui/cycle-mobile-bar"
import { SwipeCycleWrapper } from "@/components/ui/swipe-cycle-wrapper"
import { Skeleton } from "@/components/ui/skeleton"
import BudgetsLoading from "@/app/budgets/loading"
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import { Save, ChevronLeft, ChevronRight, Landmark, Plus, Edit2, X, PiggyBank, PieChart, Trash2, RotateCw, Minus, Wallet, Calendar } from "lucide-react"
import { cn } from "@/lib/utils"

import { Tilt } from "@/components/unlumen-ui/tilt"
import { ClippedCircle } from "@/components/unlumen-ui/clipped-circle"
import { MagneticButton } from "@/components/unlumen-ui/magnetic-button"
import { GlowingBadge } from "@/components/unlumen-ui/glowing-badge"
import { PrivacyValue } from "@/components/ui/privacy-value"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { BLENDER_EASE } from "@/components/ui/collapsible-section"
import { triggerHapticImpact, triggerHapticNotification } from "@/lib/haptics"
import { useSystem } from "@/lib/SystemContext"
import { t as tr, cycleText, dec } from "@/lib/i18n"
import { BUDGET_PALETTE, budgetColors } from "@/lib/budget-colors"

export interface CashPocket {
  id: string
  name: string
  targetAmount: number
  savedAmount: number
  monthlyContribution: number
  targetDate?: string
  color: string
}

interface BudgetsViewProps {
  categories: any[]
  budgets: any[]
  expenses: any[]
  cycles: any[]
  currentCycleId: string
  currencySymbol?: string
}

export function BudgetsView({
  categories: initialCategories,
  budgets: initialBudgets,
  expenses,
  cycles,
  currentCycleId,
  currencySymbol = "€"
}: BudgetsViewProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, profile, refreshProfile } = useSystem()
  const [isPending, startTransition] = useTransition()
  const [activeTab, setActiveTab] = useState<"limits" | "pockets">(() =>
    searchParams?.get("tab") === "pockets" ? "pockets" : "limits"
  )

  useEffect(() => {
    const tabParam = searchParams?.get("tab")
    if (tabParam === "pockets") setActiveTab("pockets")
    else if (tabParam === "limits") setActiveTab("limits")
  }, [searchParams])
  const [mounted, setMounted] = useState(false)
  const pocketDragControls = useDragControls()

  useEffect(() => {
    setMounted(true)
  }, [])

  // Cash Pockets & Budget Rollovers persisted in profiles.ai_journal
  const [pockets, setPockets] = useState<CashPocket[]>(() => {
    const raw = (profile?.ai_journal as any)?.pockets
    return Array.isArray(raw) ? raw : []
  })
  const [rolloverMap, setRolloverMap] = useState<Record<string, boolean>>(() => {
    const raw = (profile?.ai_journal as any)?.budget_rollovers
    return raw && typeof raw === "object" ? raw : {}
  })

  useEffect(() => {
    const rawPockets = (profile?.ai_journal as any)?.pockets
    if (Array.isArray(rawPockets)) setPockets(rawPockets)
    const rawRollovers = (profile?.ai_journal as any)?.budget_rollovers
    if (rawRollovers && typeof rawRollovers === "object") setRolloverMap(rawRollovers)
  }, [profile?.ai_journal])

  // Pocket Drawer State
  const [isPocketDrawerOpen, setIsPocketDrawerOpen] = useState(false)

  useEffect(() => {
    if (!isPocketDrawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsPocketDrawerOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isPocketDrawerOpen])
  const [editingPocketId, setEditingPocketId] = useState<string | null>(null)
  const [pocketName, setPocketName] = useState("")
  const [pocketTarget, setPocketTarget] = useState("")
  const [pocketSaved, setPocketSaved] = useState("")
  const [pocketMonthly, setPocketMonthly] = useState("")
  const [pocketDate, setPocketDate] = useState("")
  const [pocketColor, setPocketColor] = useState("#10B981")
  const [customAdjustPocketId, setCustomAdjustPocketId] = useState<string | null>(null)
  const [customAdjustAmt, setCustomAdjustAmt] = useState("")

  const persistAiJournalFields = async (patch: Record<string, any>) => {
    const targetUserId = user?.id || (await supabase.auth.getUser()).data.user?.id
    if (!targetUserId) return false
    const existing = (profile?.ai_journal && typeof profile.ai_journal === "object") ? profile.ai_journal : {}
    const updated = { ...existing, ...patch }
    const { error } = await supabase
      .from("profiles")
      .update({ ai_journal: updated })
      .eq("id", targetUserId)
    if (error) {
      console.error("Failed to update ai_journal:", error)
      return false
    }
    refreshProfile?.()
    return true
  }

  const handleToggleRollover = async (catId: string | number) => {
    const key = String(catId)
    const currentVal = rolloverMap[key] !== false
    const nextVal = !currentVal
    const prevMap = { ...rolloverMap }
    const nextMap = { ...rolloverMap, [key]: nextVal }
    setRolloverMap(nextMap)
    triggerHapticImpact()
    toast.success(nextVal ? tr("Budget rollover enabled") : tr("Budget rollover disabled"))
    const ok = await persistAiJournalFields({ budget_rollovers: nextMap })
    if (!ok) {
      setRolloverMap(prevMap)
      toast.error(tr("Failed to save rollover preference"))
    }
  }

  const openCreatePocketDrawer = () => {
    setEditingPocketId(null)
    setPocketName("")
    setPocketTarget("")
    setPocketSaved("0")
    setPocketMonthly("")
    setPocketDate("")
    setPocketColor("#10B981")
    setIsPocketDrawerOpen(true)
  }

  const openEditPocketDrawer = (p: CashPocket) => {
    setEditingPocketId(p.id)
    setPocketName(p.name)
    setPocketTarget(String(p.targetAmount))
    setPocketSaved(String(p.savedAmount))
    setPocketMonthly(String(p.monthlyContribution || ""))
    setPocketDate(p.targetDate || "")
    setPocketColor(p.color || "#10B981")
    setIsPocketDrawerOpen(true)
  }

  const handleSavePocket = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = pocketName.trim()
    const target = parseFloat(pocketTarget) || 0
    const saved = Math.max(0, parseFloat(pocketSaved) || 0)
    const monthly = Math.max(0, parseFloat(pocketMonthly) || 0)
    if (!cleanName) {
      toast.error(tr("Enter a pocket name"))
      return
    }
    if (target <= 0) {
      toast.error(tr("Target amount must be greater than 0"))
      return
    }

    const prevPockets = [...pockets]
    let nextPockets: CashPocket[]
    if (editingPocketId) {
      nextPockets = pockets.map((p) =>
        p.id === editingPocketId
          ? { ...p, name: cleanName, targetAmount: target, savedAmount: saved, monthlyContribution: monthly, targetDate: pocketDate || undefined, color: pocketColor }
          : p
      )
    } else {
      const newPocket: CashPocket = {
        id: `pocket-${Date.now()}`,
        name: cleanName,
        targetAmount: target,
        savedAmount: saved,
        monthlyContribution: monthly,
        targetDate: pocketDate || undefined,
        color: pocketColor,
      }
      nextPockets = [...pockets, newPocket]
    }

    setPockets(nextPockets)
    setIsPocketDrawerOpen(false)
    triggerHapticNotification()
    toast.success(editingPocketId ? tr("Updated \"{cleanName}\"", { cleanName: cleanName }) : tr("Created pocket \"{cleanName}\"", { cleanName: cleanName }))

    const ok = await persistAiJournalFields({ pockets: nextPockets })
    if (!ok) {
      setPockets(prevPockets)
      toast.error(tr("Failed to save pocket"))
    }
  }

  const handleAdjustPocketBalance = async (pocketId: string, delta: number) => {
    if (!delta || isNaN(delta)) return
    const prevPockets = [...pockets]
    const nextPockets = pockets.map((p) =>
      p.id === pocketId ? { ...p, savedAmount: Math.max(0, parseFloat((p.savedAmount + delta).toFixed(2))) } : p
    )
    setPockets(nextPockets)
    if (delta > 0) triggerHapticNotification()
    else triggerHapticImpact()
    toast.success(delta > 0 ? tr("Deposited {currencySymbol}{v1}", { currencySymbol: currencySymbol, v1: dec(delta, 0) }) : tr("Withdrew {currencySymbol}{v1}", { currencySymbol: currencySymbol, v1: dec(Math.abs(delta), 0) }))
    const ok = await persistAiJournalFields({ pockets: nextPockets })
    if (!ok) {
      setPockets(prevPockets)
      toast.error(tr("Failed to update pocket balance"))
    }
  }

  const handleDeletePocket = async (pocketId: string, name: string) => {
    const prevPockets = [...pockets]
    const nextPockets = pockets.filter((p) => p.id !== pocketId)
    setPockets(nextPockets)
    triggerHapticImpact()
    toast.success(tr("Deleted pocket \"{name}\"", { name: name }))
    const ok = await persistAiJournalFields({ pockets: nextPockets })
    if (!ok) {
      setPockets(prevPockets)
      toast.error(tr("Failed to delete pocket"))
    }
  }
  const [selectedCycleId, setSelectedCycleId] = useState<string>(currentCycleId || cycles[0]?.id || "")
  const [categories, setCategories] = useState(initialCategories)
  const [budgets, setBudgets] = useState(initialBudgets)
  const [editingBudgets, setEditingBudgets] = useState<{ [key: string]: string }>({})

  useEffect(() => {
    if (currentCycleId) {
      setSelectedCycleId(currentCycleId)
    }
  }, [currentCycleId])

  const currentCycle = useMemo(() => {
    return cycles.find(c => c.id === selectedCycleId) || cycles[0]
  }, [cycles, selectedCycleId])

  const currentIndex = useMemo(() => {
    return cycles.findIndex(c => c.id === (currentCycle?.id || ""))
  }, [cycles, currentCycle])
  
  // Calculate month and year for budget savings
  const startDate = currentCycle ? new Date(currentCycle.startDate) : new Date()
  const cycleMonth = startDate.getMonth() // 0-indexed
  const cycleYear = startDate.getFullYear()

  // Dynamic cycle expenses filter
  const cycleExpenses = useMemo(() => {
    if (!currentCycle) return expenses
    const startStr = currentCycle.startDate
    const endStr = currentCycle.endDate
    return expenses.filter(exp => {
      if (exp.date < startStr) return false
      if (endStr && exp.date >= endStr) return false
      return true
    })
  }, [expenses, currentCycle])

  // Previous cycle expenses for Rollover carry-over calculation
  const prevCycle = useMemo(() => {
    if (!cycles || currentIndex < 0) return null
    return cycles[currentIndex + 1] || null
  }, [cycles, currentIndex])

  const prevCycleExpenses = useMemo(() => {
    if (!prevCycle) return []
    return expenses.filter(exp => {
      if (exp.date < prevCycle.startDate) return false
      if (prevCycle.endDate && exp.date >= prevCycle.endDate) return false
      return true
    })
  }, [expenses, prevCycle])

  const pocketsSummary = useMemo(() => {
    const totalSaved = pockets.reduce((s, p) => s + (Number(p.savedAmount) || 0), 0)
    const totalTarget = pockets.reduce((s, p) => s + (Number(p.targetAmount) || 0), 0)
    const totalMonthly = pockets.reduce((s, p) => s + (Number(p.monthlyContribution) || 0), 0)
    return { totalSaved, totalTarget, totalMonthly }
  }, [pockets])

  // Sync state if props change
  useEffect(() => {
    setCategories(initialCategories)
    setBudgets(initialBudgets)
  }, [initialBudgets, initialCategories])

  useEffect(() => {
    setEditingBudgets(
      categories.reduce((acc, cat) => {
        const cycleBudget = budgets.find(b => b.category_id === cat.id && b.month === cycleMonth + 1 && b.year === cycleYear)
        const fallbackBudget = budgets.find(b => b.category_id === cat.id)
        const budget = cycleBudget || fallbackBudget
        acc[cat.id] = budget ? budget.amount.toString() : "0"
        return acc
      }, {} as { [key: string]: string })
    )
  }, [categories, budgets, cycleMonth, cycleYear])

  // New Budget Targets state
  const [isAdding, setIsAdding] = useState(false)
  const [editingCat, setEditingCat] = useState<any | null>(null)
  const budgetDragControls = useDragControls()
  const [newCatName, setNewCatName] = useState("")
  const [newCatLimit, setNewCatLimit] = useState("")
  const [newCatColor, setNewCatColor] = useState(BUDGET_PALETTE[0])
  const colorByCat = useMemo(() => budgetColors(categories), [categories])
  const isDrawerOpen = isAdding || editingCat !== null
  // A budget is a limit on a category: only categories with one show here, the others can be given one
  const hasLimit = (id: number | string) => limitFor(budgets, id, cycleMonth + 1, cycleYear) > 0
  const withLimit = categories.filter(c => hasLimit(c.id))
  const withoutLimit = categories.filter(c => !hasLimit(c.id))
  const [pickedId, setPickedId] = useState("")

  const closeDrawer = () => {
    setIsAdding(false)
    setEditingCat(null)
  }

  const openCreateDrawer = () => {
    const used = new Set(Object.values(colorByCat).map(c => c.toUpperCase()))
    setNewCatName("")
    setNewCatLimit("")
    setNewCatColor(BUDGET_PALETTE.find(c => !used.has(c)) || BUDGET_PALETTE[0])
    setEditingCat(null)
    setPickedId(withoutLimit[0] ? String(withoutLimit[0].id) : "")
    setIsAdding(true)
  }

  const openEditDrawer = (cat: any, amount: number) => {
    handleBudgetChange(cat.id, amount.toString())
    setIsAdding(false)
    setEditingCat(cat)
  }

  useEffect(() => {
    if (!isDrawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isDrawerOpen])

  const handleAddBudget = async (e: React.FormEvent) => {
    e.preventDefault()
    if (pickedId) {
      if (!((parseFloat(newCatLimit) || 0) > 0)) {
        toast.error(tr("Please specify a budget limit greater than 0."))
        return
      }
      setIsAdding(false)
      await handleSaveBudget(pickedId, newCatLimit)
      setNewCatLimit("")
      return
    }
    if (!newCatName.trim()) {
      toast.error(tr("Please specify a category name."))
      return
    }

    const limit = parseFloat(newCatLimit) || 0
    if (limit <= 0) {
      toast.error(tr("Please specify a budget limit greater than 0."))
      return
    }
    if (limit > 1000000) {
      toast.error(tr("Budget limit exceeds realistic limits (max €1,000,000)."))
      return
    }

    try {
      const targetUserId = user?.id || (await supabase.auth.getUser()).data.user?.id

      // 1. Insert category with explicit user_id
      const { data: catData, error: catError } = await supabase
        .from("categories")
        .insert({
          name: newCatName.trim(),
          color: newCatColor,
          icon: "Plus",
          user_id: targetUserId
        })
        .select()

      if (catError) {
        if (catError.code === "23505") { // Unique violation check
          toast.error(tr("You already have a category with this name."))
        } else {
          throw catError
        }
        return
      }

      const newCategory = catData[0]

      // 2. Insert budget with explicit user_id
      const { error: budError } = await supabase
        .from("budgets")
        .insert({
          category_id: newCategory.id,
          amount: limit,
          month: cycleMonth + 1,
          year: cycleYear,
          user_id: targetUserId
        })

      if (budError) throw budError

      toast.success(tr("Category \"{name}\" created with budget target", { name: newCategory.name }))
      setNewCatName("")
      setNewCatLimit("")
      setIsAdding(false)
      
      // Optimistically update categories and budgets
      setCategories(prev => [...prev, newCategory])
      setBudgets(prev => [...prev, {
        id: `bud-${Date.now()}`,
        category_id: newCategory.id,
        amount: limit,
        month: cycleMonth + 1,
        year: cycleYear
      }])

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("veril_budget_updated"))
      }

      // Refresh props from server
      router.refresh()
    } catch (err: any) {
      console.error(err)
      toast.error(tr("Failed to store budget target: {message}", { message: err.message }))
    }
  }

  const handleRemoveLimit = async (catId: string | number, catName: string) => {
    if (!confirm(tr("Remove the limit from {name}? The category and its transactions stay.", { name: catName }))) return

    const previousBudgets = [...budgets]
    setBudgets(prev => prev.filter(b => String(b.category_id) !== String(catId)))

    const { error } = await supabase.from("budgets").delete().eq("category_id", catId)
    if (error) {
      setBudgets(previousBudgets)
      toast.error(tr("Failed to save budget"))
      return
    }
    toast.success(tr("Limit removed"))
    window.dispatchEvent(new Event("veril_budget_updated"))
    router.refresh()
  }

  const handleCycleSelect = (newCycleId: string) => {
    setSelectedCycleId(newCycleId)
    startTransition(() => {
      router.push(`/budgets?cycleId=${newCycleId}`, { scroll: false })
    })
  }

  const navigateCycle = (direction: 'prev' | 'next') => {
    const nextIndex = direction === 'prev' ? currentIndex + 1 : currentIndex - 1
    if (cycles[nextIndex]) {
      handleCycleSelect(cycles[nextIndex].id)
    }
  }

  const handleBudgetChange = (categoryId: string, value: string) => {
    setEditingBudgets(prev => ({ ...prev, [categoryId]: value }))
  }

  const handleSaveBudget = async (categoryId: string | number, value?: string) => {
    const amount = parseFloat(value ?? editingBudgets[categoryId]) || 0
    if (amount < 0) {
      toast.error(tr("Budget must be a non-negative number."))
      return
    }
    if (amount > 1000000) {
      toast.error(tr("Budget amount exceeds realistic limits (max €1,000,000)."))
      return
    }
    setEditingCat(null)
    const existingBudget = budgets.find(b => String(b.category_id) === String(categoryId) && b.month === (cycleMonth + 1) && b.year === cycleYear)

    // Save previous state to revert on failure
    const previousBudgets = [...budgets]

    // Optimistically update state instantly
    if (existingBudget) {
      setBudgets(prev => prev.map(b => String(b.id) === String(existingBudget.id) ? { ...b, amount } : b))
    } else {
      const tempId = `temp-bud-${Date.now()}`
      setBudgets(prev => [...prev, { id: tempId, category_id: categoryId, amount, month: cycleMonth + 1, year: cycleYear }])
    }
    toast.success(tr("Budget updated"))
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("veril_budget_updated"))
    }

    let error
    let insertedData: any = null
    if (existingBudget) {
      const { error: updateError } = await supabase
        .from("budgets")
        .update({ amount })
        .eq("id", existingBudget.id)
      error = updateError
    } else {
      const { data, error: insertError } = await supabase
        .from("budgets")
        .insert({
          category_id: typeof categoryId === "string" && !isNaN(Number(categoryId)) ? Number(categoryId) : categoryId,
          amount,
          month: cycleMonth + 1,
          year: cycleYear
        })
        .select()
      error = insertError
      insertedData = data?.[0]
    }

    if (error) {
      toast.error(tr("Failed to save budget"))
      setBudgets(previousBudgets)
      console.error(error)
    } else {
      if (insertedData) {
        setBudgets(prev => prev.map(b => b.id.toString().startsWith("temp-bud-") ? insertedData : b))
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("veril_budget_updated"))
      }
      router.refresh()
    }
  }

  return (
    <SwipeCycleWrapper
      cycles={cycles}
      currentCycleId={selectedCycleId}
      route="/budgets"
      onCycleChange={handleCycleSelect}
    >
      {isPending ? (
        <BudgetsLoading />
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto max-w-[1500px] p-3.5 md:p-6 space-y-4 md:space-y-6 w-full pb-36 md:pb-8"
        >
        {/* 1. Header */}
      <header className="flex items-center justify-between gap-3 border-b border-foreground/10 pb-3.5 md:pb-5 relative flex-wrap sm:flex-nowrap">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5 text-[9px] md:text-[10px] font-mono tracking-[0.2em] uppercase text-muted-foreground">
            <PieChart className="h-3.5 w-3.5" />
            <span>{tr("Budget Limits ")}{currentCycle ? `[${cycleText(currentCycle.label)}]` : ''}
            </span>
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tighter uppercase leading-none break-words">{tr("Budgets")}</h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {cycles.length > 0 && (
            <div className="hidden md:flex items-center border border-border ledger-border bg-card overflow-hidden shrink-0">
              <button 
                onClick={() => navigateCycle('prev')} 
                disabled={currentIndex >= cycles.length - 1} 
                className="px-3.5 py-2 hover:bg-muted transition-colors disabled:opacity-40 border-r border-border cursor-pointer disabled:cursor-not-allowed"
                aria-label={tr("Previous paycheck cycle")}
              >
                <ChevronLeft className="h-4 w-4 text-foreground" />
              </button>
              <button 
                onClick={() => navigateCycle('next')} 
                disabled={currentIndex <= 0} 
                className="px-3.5 py-2 hover:bg-muted transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                aria-label={tr("Next paycheck cycle")}
              >
                <ChevronRight className="h-4 w-4 text-foreground" />
              </button>
            </div>
          )}
        </div>
      </header>

      <p className="text-xs text-muted-foreground">{tr("A budget is the spending limit of a category.")}</p>

      <div className="grid gap-3.5 md:gap-5 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 pb-6 [content-visibility:auto] [contain-intrinsic-size:1px_400px]">
        {/* Create Target Vector Card — compact horizontal bar on mobile, tall card on desktop */}
        <button 
          onClick={openCreateDrawer}
          className={cn(
            "border border-dashed border-border hover:border-foreground/40 hover:bg-secondary/10 transition-all p-4 md:p-10 flex-row md:flex-col items-center justify-center gap-3 md:gap-0 text-left md:text-center cursor-pointer min-h-[64px] md:min-h-[200px] rounded-[10px] group",
            withLimit.length > 0 ? "hidden md:flex" : "flex"
          )}
        >
          <Plus className="h-5 w-5 md:h-8 md:w-8 text-muted-foreground group-hover:text-foreground group-hover:scale-110 transition-all md:mb-3 shrink-0" />
          <div>
            <span className="text-xs font-bold uppercase tracking-widest font-mono block">{tr("Set a limit")}</span>
            <span className="text-[9px] text-muted-foreground uppercase mt-0.5 block">{tr("On a category")}</span>
          </div>
        </button>

        {withLimit.map((cat) => {
          const cycleBudget = budgets.find(b => b.category_id === cat.id && b.month === cycleMonth + 1 && b.year === cycleYear)
          const fallbackBudget = budgets.find(b => b.category_id === cat.id)
          const budget = cycleBudget || fallbackBudget
          const budgetAmount = budget ? parseFloat(budget.amount) : 0

          // Budget Rollover calculation from previous cycle's unused remainder (ON by default)
          const isRolloverEnabled = rolloverMap[String(cat.id)] !== false
          let rolloverCarry = 0
          if (isRolloverEnabled && prevCycle && budgetAmount > 0) {
            const prevStart = new Date(prevCycle.startDate)
            const prevBud =
              budgets.find(b => b.category_id === cat.id && b.month === prevStart.getMonth() + 1 && b.year === prevStart.getFullYear()) ||
              fallbackBudget
            const prevLimit = prevBud ? parseFloat(prevBud.amount) : budgetAmount
            const prevNet = prevCycleExpenses
              .filter(exp => exp.category_id === cat.id)
              .reduce((sum, exp) => sum + (parseFloat(exp.amount) || 0), 0)
            const prevSpent = prevNet < 0 ? Math.abs(prevNet) : 0
            rolloverCarry = Math.max(0, prevLimit - prevSpent)
          }
          const effectiveLimit = budgetAmount + rolloverCarry
          
          // Calculate net pocket balance for this cycle (inflows > 0, outflows < 0)
          const netBalance = cycleExpenses
            .filter(exp => exp.category_id === cat.id)
            .reduce((sum, exp) => sum + (parseFloat(exp.amount) || 0), 0)
          
          const isProfitable = netBalance > 0
          const netSpent = netBalance < 0 ? Math.abs(netBalance) : 0
          const netProfit = isProfitable ? netBalance : 0

          const progressPercent = effectiveLimit > 0 
            ? (Math.abs(netBalance) / effectiveLimit) * 100 
            : 0
          
          const isOverBudget = !isProfitable && netSpent > effectiveLimit && effectiveLimit > 0

          const color = colorByCat[String(cat.id)]

          return (
            <Tilt key={cat.id} rotationFactor={5} style={isOverBudget ? { borderColor: "rgba(244, 63, 94, 0.55)" } : undefined} className="relative overflow-hidden flex flex-col group transition-shadow hover:shadow-lg md:min-h-[210px]">
              <CardHeader className="p-4 sm:p-6 pb-2.5 z-10">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <div 
                      className="h-3 w-3 rounded-full shrink-0" 
                      style={{ backgroundColor: color, boxShadow: `0 0 0 3px color-mix(in srgb, ${color} 22%, transparent)` }} 
                    />
                    <CardTitle className="text-xs sm:text-sm font-bold uppercase tracking-tight truncate font-sans text-foreground">
                      {cat.name}
                    </CardTitle>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isProfitable ? (
                      <span className="text-[10px] font-mono font-bold uppercase text-emerald-500 bg-emerald-500/10 border border-emerald-500/30 rounded-[6px] px-2 py-0.5">
                        +{dec(netProfit, 2)}{tr(" Surplus")}</span>
                    ) : isOverBudget ? (
                      <span className="text-[10px] font-mono font-bold uppercase text-destructive bg-destructive/10 border border-destructive/30 rounded-[6px] px-2 py-0.5">{tr("Over Target")}</span>
                    ) : null}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleToggleRollover(cat.id)
                      }}
                      className={cn(
                        "p-1 transition-all cursor-pointer rounded-[6px] border border-transparent",
                        isRolloverEnabled
                          ? "text-foreground/75 hover:text-foreground hover:bg-foreground/[0.08]"
                          : "text-muted-foreground/30 hover:text-foreground hover:bg-foreground/[0.06]"
                      )}
                      title={
                        isRolloverEnabled
                          ? tr("Rollover active — unused budget carries into next cycle (tap to disable)")
                          : tr("Rollover off — tap to carry unused budget into next cycle")
                      }
                      aria-label={isRolloverEnabled ? tr("Disable rollover for {name}", { name: cat.name }) : tr("Enable rollover for {name}", { name: cat.name })}
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleRemoveLimit(cat.id, cat.name)
                      }}
                      className="opacity-70 md:opacity-0 group-hover:opacity-100 p-1 hover:bg-destructive/15 text-muted-foreground hover:text-destructive transition-all cursor-pointer rounded-[6px] border border-transparent hover:border-destructive/30"
                      title={tr("Remove the limit from {name}", { name: cat.name })}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-4 sm:p-6 pt-0 flex-1 space-y-3.5 z-10 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex justify-between items-center text-xs font-mono">
                    <span className="text-muted-foreground uppercase text-[10px] tracking-wider font-semibold">
                      {isProfitable ? tr("Net Surplus") : tr("Net Spent")}
                    </span>
                    <span className={cn("font-bold text-right tabular-nums", isProfitable ? "text-emerald-600 dark:text-emerald-400" : "text-foreground")}>
                      <PrivacyValue>
                        {isProfitable ? `+${currencySymbol}${dec(netProfit, 2)}` : `${currencySymbol}${dec(netSpent, 2)}`}
                      </PrivacyValue>
                    </span>
                  </div>

                  <div 
                    onClick={() => openEditDrawer(cat, budgetAmount)}
                    className="flex justify-between items-center text-xs font-mono border-b border-border/50 pb-2 cursor-pointer group/limit hover:border-foreground/40 transition-colors select-none"
                    title={tr("Tap to edit budget limit")}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground uppercase text-[10px] tracking-wider font-semibold group-hover/limit:text-foreground transition-colors">
                        {rolloverCarry > 0 ? tr("Effective Limit") : tr("Budget Limit")}
                      </span>
                      <Edit2 className="h-3 w-3 text-muted-foreground/60 opacity-55 md:opacity-0 group-hover/limit:opacity-100 transition-opacity" />
                    </div>

                    <div className="text-right">
                      <span className="font-bold tabular-nums text-foreground group-hover/limit:underline decoration-dotted">
                        <PrivacyValue>{currencySymbol}{dec(effectiveLimit, 2)}</PrivacyValue>
                      </span>
                      {rolloverCarry > 0 && (
                        <span className="block text-[9px] text-emerald-400 font-mono">
                          +{currencySymbol}{dec(rolloverCarry, 0)} {tr("carried over")}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[9px] font-mono text-muted-foreground uppercase">
                    <span>{isProfitable ? tr("Surplus") : tr("Budget Usage")}</span>
                    <span className={cn(isProfitable ? "text-emerald-500 font-bold" : isOverBudget ? "text-rose-400 font-bold" : "")}>
                      {isProfitable ? tr("+{v0}% surplus", { v0: dec(progressPercent, 0) }) : tr("{v0}% used", { v0: dec(progressPercent, 0) })}
                    </span>
                  </div>
                  <div className="relative w-full h-2 surface-well rounded-full overflow-hidden">
                    {isProfitable ? (
                      <div 
                        className="h-full bg-emerald-500/85 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, progressPercent)}%` }}
                      />
                    ) : (
                      <div 
                        className={cn("h-full rounded-full transition-all duration-500", isOverBudget && "bg-rose-500")}
                        style={{
                          width: `${Math.min(100, progressPercent)}%`,
                          ...(isOverBudget
                            ? { backgroundImage: "repeating-linear-gradient(135deg, transparent 0 4px, rgba(0,0,0,0.35) 4px 7px)" }
                            : { backgroundColor: color }),
                        }}
                      />
                    )}
                  </div>
                </div>
              </CardContent>
            </Tilt>
          )
        })}
      </div>

        </motion.div>
      )}

      {/* Mobile Bottom-Right Floating Add Button (matches Ledger / Portfolio / Pockets) */}
      <button
        type="button"
        onClick={() => {
          triggerHapticImpact()
          openCreateDrawer()
        }}
        aria-label={tr("Set a limit")}
        className="md:hidden fixed bottom-[calc(6.75rem+max(0.5rem,env(safe-area-inset-bottom,0px)))] right-4 z-[99985] h-12 w-12 rounded-xl bg-white text-black font-extrabold shadow-2xl flex items-center justify-center hover:bg-gray-100 border border-white/20 cursor-pointer select-none transition-all active:scale-95"
      >
        <Plus className="h-5 w-5 stroke-[2.5]" />
      </button>

      {/* Native Draggable Bottom Drawer for Create/Edit Budget */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {isDrawerOpen && (
              <motion.div
                key="budget-drawer-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={closeDrawer}
                // Portal events still bubble in React: keep them away from the cycle swipe
                onTouchStart={(e) => e.stopPropagation()}
                className="fixed inset-0 z-[100020] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
              >
                <motion.div
                  key="budget-drawer-sheet"
                  initial={{ y: "100%", opacity: 0.96 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: "100%", opacity: 0 }}
                  transition={{ duration: 0.36, ease: BLENDER_EASE }}
                  drag="y"
                  dragListener={false}
                  dragControls={budgetDragControls}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0, bottom: 0.55 }}
                  onDragEnd={(_, info) => {
                    if (info.offset.y > 85 || info.velocity.y > 260) {
                      closeDrawer()
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md bg-popover dark:bg-[#101015] border-t sm:border border-border dark:border-white/[0.12] rounded-t-2xl sm:rounded-2xl shadow-[0_-16px_48px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col overflow-hidden max-h-[88dvh]"
                >
                  <div
                    onPointerDown={(e) => budgetDragControls.start(e)}
                    className="w-full flex justify-center pt-2.5 pb-1.5 cursor-grab active:cursor-grabbing select-none shrink-0 touch-none"
                  >
                    <div className="w-12 h-1 bg-foreground/20 dark:bg-white/[0.22] rounded-full" />
                  </div>

                  <div className="px-5 pb-3.5 pt-1 border-b border-border dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
                    <div className="min-w-0">
                      <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
                        {editingCat ? tr("Edit Budget") : tr("Set a limit")}
                      </h3>
                      {editingCat ? (
                        <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-sans mt-0.5">
                          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: colorByCat[String(editingCat.id)] }} />
                          <span className="truncate">{editingCat.name}</span>
                        </p>
                      ) : (
                        <p className="text-[10px] text-muted-foreground font-sans mt-0.5">{tr("Choose a category and the most you want to spend on it.")}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={closeDrawer}
                      aria-label={tr("Cancel")}
                      className="h-9 w-9 shrink-0 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] hover:bg-white/[0.1] border border-border dark:border-white/[0.08] flex items-center justify-center cursor-pointer"
                    >
                      <X className="h-4 w-4 text-muted-foreground hover:text-foreground" />
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      if (editingCat) {
                        e.preventDefault()
                        handleSaveBudget(editingCat.id)
                      } else {
                        handleAddBudget(e)
                      }
                    }}
                    className="p-5 space-y-4 overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]"
                  >
                    {!editingCat && withoutLimit.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {[...withoutLimit, { id: "", name: tr("New Category") }].map(cat => {
                          const id = String(cat.id)
                          return (
                            <button
                              key={id || "new"}
                              type="button"
                              onClick={() => setPickedId(id)}
                              aria-pressed={pickedId === id}
                              className={cn(
                                "flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border text-xs font-medium cursor-pointer transition-colors",
                                pickedId === id
                                  ? "bg-foreground border-foreground text-background"
                                  : "border-border text-muted-foreground hover:text-foreground"
                              )}
                            >
                              {id ? <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: colorByCat[id] }} /> : <Plus className="h-3 w-3" />}
                              {cat.name}
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {!editingCat && !pickedId && (
                      <div className="space-y-1.5">
                        <Label htmlFor="newCatName" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">{tr("Category Name")}</Label>
                        <Input
                          id="newCatName"
                          placeholder={tr("e.g. Subscriptions")}
                          value={newCatName}
                          onChange={(e) => setNewCatName(e.target.value)}
                          required
                          className="h-10 rounded-[8px] bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.1] text-base sm:text-xs"
                        />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="budgetLimit" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">{tr("Monthly Limit (")}{currencySymbol})</Label>
                      <Input
                        id="budgetLimit"
                        type="number"
                        step={editingCat ? "any" : "0.01"}
                        inputMode="decimal"
                        placeholder={dec(100, 2)}
                        value={editingCat ? (editingBudgets[editingCat.id] ?? "") : newCatLimit}
                        onChange={(e) => editingCat ? handleBudgetChange(editingCat.id, e.target.value) : setNewCatLimit(e.target.value)}
                        required={!editingCat}
                        className="h-10 rounded-[8px] bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.1] text-base sm:text-xs font-mono"
                      />
                    </div>

                    {!editingCat && !pickedId && (
                      <div className="space-y-1.5">
                        <Label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">{tr("Color")}</Label>
                        <div className="flex flex-wrap gap-2.5">
                          {BUDGET_PALETTE.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setNewCatColor(c)}
                              aria-pressed={newCatColor === c}
                              aria-label={c}
                              className={cn(
                                "h-6 w-6 rounded-full border transition-transform cursor-pointer",
                                newCatColor === c
                                  ? "scale-125 border-foreground ring-2 ring-foreground/30"
                                  : "border-transparent opacity-75"
                              )}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    <Button
                      type="submit"
                      className="w-full h-11 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 font-mono text-xs font-bold uppercase tracking-wider cursor-pointer"
                    >
                      {editingCat ? tr("Save Changes") : tr("Set a limit")}
                    </Button>
                  </form>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Mobile sticky cycle nav bar (above bottom nav) */}
      <CycleMobileBar
        cycles={cycles}
        currentCycleId={selectedCycleId}
        route="/budgets"
        onCycleChange={handleCycleSelect}
      />
    </SwipeCycleWrapper>
  )
}
