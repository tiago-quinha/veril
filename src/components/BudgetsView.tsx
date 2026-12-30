"use client"

import { useState, useEffect, useTransition, useMemo } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence, useDragControls } from "framer-motion"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useCycleSwipe } from "@/hooks/useCycleSwipe"
import { CycleMobileBar } from "@/components/ui/cycle-mobile-bar"
import { SwipeCycleWrapper } from "@/components/ui/swipe-cycle-wrapper"
import { Skeleton } from "@/components/ui/skeleton"
import BudgetsLoading from "@/app/budgets/loading"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import { Save, ChevronLeft, ChevronRight, Landmark, Plus, Edit2, Check, X, PiggyBank, PieChart, Trash2, RotateCw, Minus, Wallet, Calendar } from "lucide-react"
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
  const { user, profile, refreshProfile } = useSystem()
  const [isPending, startTransition] = useTransition()
  const [activeTab, setActiveTab] = useState<"limits" | "pockets">("limits")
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
    const nextVal = !rolloverMap[key]
    const prevMap = { ...rolloverMap }
    const nextMap = { ...rolloverMap, [key]: nextVal }
    setRolloverMap(nextMap)
    triggerHapticImpact()
    toast.success(nextVal ? "Budget rollover enabled" : "Budget rollover disabled")
    const ok = await persistAiJournalFields({ budget_rollovers: nextMap })
    if (!ok) {
      setRolloverMap(prevMap)
      toast.error("Failed to save rollover preference")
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
      toast.error("Enter a pocket name")
      return
    }
    if (target <= 0) {
      toast.error("Target amount must be greater than 0")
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
    toast.success(editingPocketId ? `Updated "${cleanName}"` : `Created pocket "${cleanName}"`)

    const ok = await persistAiJournalFields({ pockets: nextPockets })
    if (!ok) {
      setPockets(prevPockets)
      toast.error("Failed to save pocket")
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
    toast.success(delta > 0 ? `Deposited ${currencySymbol}${delta.toFixed(0)}` : `Withdrew ${currencySymbol}${Math.abs(delta).toFixed(0)}`)
    const ok = await persistAiJournalFields({ pockets: nextPockets })
    if (!ok) {
      setPockets(prevPockets)
      toast.error("Failed to update pocket balance")
    }
  }

  const handleDeletePocket = async (pocketId: string, name: string) => {
    const prevPockets = [...pockets]
    const nextPockets = pockets.filter((p) => p.id !== pocketId)
    setPockets(nextPockets)
    triggerHapticImpact()
    toast.success(`Deleted pocket "${name}"`)
    const ok = await persistAiJournalFields({ pockets: nextPockets })
    if (!ok) {
      setPockets(prevPockets)
      toast.error("Failed to delete pocket")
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
  const [activeEditingId, setActiveEditingId] = useState<string | null>(null)
  const [newCatName, setNewCatName] = useState("")
  const [newCatLimit, setNewCatLimit] = useState("")
  const [newCatColor, setNewCatColor] = useState("#3357FF") // Default Neon Blue

  const handleAddBudget = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newCatName.trim()) {
      toast.error("Please specify a category name.")
      return
    }

    const limit = parseFloat(newCatLimit) || 0
    if (limit <= 0) {
      toast.error("Please specify a budget limit greater than 0.")
      return
    }
    if (limit > 1000000) {
      toast.error("Budget limit exceeds realistic limits (max €1,000,000).")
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
          toast.error("You already have a category with this name.")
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

      toast.success(`Category "${newCategory.name}" created with budget target`)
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
        window.dispatchEvent(new Event("leger_budget_updated"))
      }

      // Refresh props from server
      router.refresh()
    } catch (err: any) {
      console.error(err)
      toast.error(`Failed to store budget target: ${err.message}`)
    }
  }

  const handleDeleteCategory = async (catId: string | number, catName: string) => {
    if (!confirm(`Delete category "${catName}" and its budget targets?`)) return

    // Optimistic UI update
    const previousCategories = [...categories]
    const previousBudgets = [...budgets]
    setCategories(prev => prev.filter(c => c.id !== catId))
    setBudgets(prev => prev.filter(b => b.category_id !== catId))
    toast.success(`Category "${catName}" deleted`)
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("leger_budget_updated"))
    }

    try {
      const { error } = await supabase
        .from("categories")
        .delete()
        .eq("id", catId)

      if (error) throw error
      router.refresh()
    } catch (err: any) {
      // Revert state on failure
      setCategories(previousCategories)
      setBudgets(previousBudgets)
      toast.error(`Failed to delete category: ${err.message}`)
    }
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

  const handleSaveBudget = async (categoryId: string | number) => {
    const amount = parseFloat(editingBudgets[categoryId]) || 0
    if (amount < 0) {
      toast.error("Budget must be a non-negative number.")
      return
    }
    if (amount > 1000000) {
      toast.error("Budget amount exceeds realistic limits (max €1,000,000).")
      return
    }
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
    toast.success("Budget updated")
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("leger_budget_updated"))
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
      toast.error("Failed to save budget")
      setBudgets(previousBudgets)
      console.error(error)
    } else {
      if (insertedData) {
        setBudgets(prev => prev.map(b => b.id.toString().startsWith("temp-bud-") ? insertedData : b))
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("leger_budget_updated"))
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
      disabled={activeTab === "pockets"}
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
            {activeTab === "limits" ? <PieChart className="h-3.5 w-3.5" /> : <PiggyBank className="h-3.5 w-3.5" />}
            <span>
              {activeTab === "limits"
                ? `Budget Limits ${currentCycle ? `[${currentCycle.label.replace('Cycle: ', '')}]` : ''}`
                : `Sinking Funds · ${pockets.length} Active`}
            </span>
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tighter uppercase leading-none break-words">
            {activeTab === "limits" ? "Budgets" : "Pockets"}
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0 w-full sm:w-auto justify-between sm:justify-end">
          <SegmentedControl
            layoutId="budgetsViewTab"
            value={activeTab}
            onChange={(val) => setActiveTab(val as "limits" | "pockets")}
            options={[
              { value: "limits", label: "Limits" },
              { value: "pockets", label: pockets.length > 0 ? `Pockets (${pockets.length})` : "Pockets" },
            ]}
          />

          {cycles.length > 0 && activeTab === "limits" && (
            <div className="hidden md:flex items-center border border-border ledger-border bg-card overflow-hidden shrink-0">
              <button 
                onClick={() => navigateCycle('prev')} 
                disabled={currentIndex >= cycles.length - 1} 
                className="px-3.5 py-2 hover:bg-muted transition-colors disabled:opacity-40 border-r border-border cursor-pointer disabled:cursor-not-allowed"
                aria-label="Previous paycheck cycle"
              >
                <ChevronLeft className="h-4 w-4 text-foreground" />
              </button>
              <button 
                onClick={() => navigateCycle('next')} 
                disabled={currentIndex <= 0} 
                className="px-3.5 py-2 hover:bg-muted transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Next paycheck cycle"
              >
                <ChevronRight className="h-4 w-4 text-foreground" />
              </button>
            </div>
          )}
        </div>
      </header>

      {activeTab === "limits" ? (
      <div className="grid gap-3.5 md:gap-5 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 pb-6 [content-visibility:auto] [contain-intrinsic-size:1px_400px]">
        {/* Create Target Vector Card — compact horizontal bar on mobile, tall card on desktop */}
        {!isAdding ? (
          <button 
            onClick={() => setIsAdding(true)}
            className="border border-dashed border-border hover:border-foreground/40 hover:bg-secondary/10 transition-all p-4 md:p-10 flex flex-row md:flex-col items-center justify-center gap-3 md:gap-0 text-left md:text-center cursor-pointer min-h-[64px] md:min-h-[200px] rounded-[10px] group"
          >
            <Plus className="h-5 w-5 md:h-8 md:w-8 text-muted-foreground group-hover:text-foreground group-hover:scale-110 transition-all md:mb-3 shrink-0" />
            <div>
              <span className="text-xs font-bold uppercase tracking-widest font-mono block">Create Budget Target</span>
              <span className="text-[9px] text-muted-foreground uppercase mt-0.5 block">Add new category limit</span>
            </div>
          </button>
        ) : (
          <Card className="border-border ledger-border bg-card relative overflow-hidden flex flex-col group min-h-[220px]">
            <CardHeader className="p-4 sm:p-5 pb-2.5">
              <CardTitle className="text-sm font-bold uppercase tracking-widest flex items-center justify-between">
                <span>New Budget</span>
                <button onClick={() => setIsAdding(false)} className="text-muted-foreground hover:text-foreground text-xs uppercase font-mono">Cancel</button>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 sm:p-5 pt-0 flex-1 space-y-3">
              <form onSubmit={handleAddBudget} className="space-y-4">
                <div className="space-y-1">
                  <Label htmlFor="newCatName" className="text-[9px] font-mono uppercase text-muted-foreground">Category Name</Label>
                  <Input 
                    id="newCatName"
                    placeholder="e.g. Subscriptions"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    required
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="newCatLimit" className="text-[9px] font-mono uppercase text-muted-foreground">Monthly Limit ({currencySymbol})</Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">{currencySymbol}</span>
                    <Input 
                      id="newCatLimit"
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      pattern="[0-9]*"
                      placeholder="100.00"
                      value={newCatLimit}
                      onChange={(e) => setNewCatLimit(e.target.value)}
                      required
                      className="pl-7 h-9 text-xs"
                    />
                  </div>
                </div>

                {/* Accent selection */}
                <div className="space-y-1.5">
                  <Label className="text-[9px] font-mono uppercase text-muted-foreground">Color</Label>
                  <div className="flex gap-2.5">
                    {["#3357FF", "#8B5CF6", "#10B981", "#F59E0B", "#F43F5E", "#64748B"].map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setNewCatColor(color)}
                        className={cn(
                          "w-5 h-5 rounded-full border transition-transform",
                          newCatColor === color ? "scale-125 border-foreground" : "border-transparent opacity-80"
                        )}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </div>

                <Button type="submit" className="w-full h-9 uppercase font-mono text-[9px] tracking-wider font-bold">
                  Initialize Target
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {categories.map((cat) => {
          const cycleBudget = budgets.find(b => b.category_id === cat.id && b.month === cycleMonth + 1 && b.year === cycleYear)
          const fallbackBudget = budgets.find(b => b.category_id === cat.id)
          const budget = cycleBudget || fallbackBudget
          const budgetAmount = budget ? parseFloat(budget.amount) : 0

          // Budget Rollover calculation from previous cycle's unused remainder
          const isRolloverEnabled = !!rolloverMap[String(cat.id)]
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

          const isEditing = activeEditingId === cat.id

          return (
            <Tilt key={cat.id} rotationFactor={5} className="relative overflow-hidden flex flex-col group transition-shadow hover:shadow-lg md:min-h-[210px]">
              <CardHeader className="p-4 sm:p-6 pb-2.5 z-10">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <div 
                      className="h-3 w-3 rounded-full shrink-0" 
                      style={{ backgroundColor: cat.color }} 
                    />
                    <CardTitle className="text-xs sm:text-sm font-bold uppercase tracking-tight truncate font-sans text-foreground">
                      {cat.name}
                    </CardTitle>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isProfitable ? (
                      <span className="text-[10px] font-mono font-bold uppercase text-emerald-500 bg-emerald-500/10 border border-emerald-500/30 rounded-[6px] px-2 py-0.5">
                        +{netProfit.toFixed(2)} Surplus
                      </span>
                    ) : isOverBudget ? (
                      <span className="text-[10px] font-mono font-bold uppercase text-destructive bg-destructive/10 border border-destructive/30 rounded-[6px] px-2 py-0.5">
                        Over Target
                      </span>
                    ) : null}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDeleteCategory(cat.id, cat.name)
                      }}
                      className="opacity-70 md:opacity-0 group-hover:opacity-100 p-1 hover:bg-destructive/15 text-muted-foreground hover:text-destructive transition-all cursor-pointer rounded-[6px] border border-transparent hover:border-destructive/30"
                      title={`Delete ${cat.name}`}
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
                      {isProfitable ? "Net Surplus" : "Net Spent"}
                    </span>
                    <span className={cn("font-bold text-right tabular-nums", isProfitable ? "text-emerald-600 dark:text-emerald-400" : "text-foreground")}>
                      <PrivacyValue>
                        {isProfitable ? `+${currencySymbol}${netProfit.toFixed(2)}` : `${currencySymbol}${netSpent.toFixed(2)}`}
                      </PrivacyValue>
                    </span>
                  </div>

                  <div 
                    onClick={() => !isEditing && setActiveEditingId(cat.id)}
                    className={cn(
                      "flex justify-between items-center text-xs font-mono border-b border-border/50 pb-2",
                      !isEditing && "cursor-pointer group/limit hover:border-foreground/40 transition-colors select-none"
                    )}
                    title={!isEditing ? "Tap to edit budget limit" : undefined}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground uppercase text-[10px] tracking-wider font-semibold group-hover/limit:text-foreground transition-colors">
                        {rolloverCarry > 0 ? "Effective Limit" : "Budget Limit"}
                      </span>
                      {!isEditing && (
                        <Edit2 className="h-3 w-3 text-muted-foreground/60 opacity-55 md:opacity-0 group-hover/limit:opacity-100 transition-opacity" />
                      )}
                    </div>

                    {!isEditing ? (
                      <div className="text-right">
                        <span className="font-bold tabular-nums text-foreground group-hover/limit:underline decoration-dotted">
                          <PrivacyValue>{currencySymbol}{effectiveLimit.toFixed(2)}</PrivacyValue>
                        </span>
                        {rolloverCarry > 0 && (
                          <span className="block text-[9px] text-emerald-400 font-mono">
                            +{currencySymbol}{rolloverCarry.toFixed(0)} rollover
                          </span>
                        )}
                      </div>
                    ) : (
                      <form 
                        onSubmit={(e) => {
                          e.preventDefault()
                          handleSaveBudget(cat.id)
                          setActiveEditingId(null)
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <div className="relative flex items-center">
                          <span className="text-muted-foreground text-xs font-mono select-none mr-0.5">{currencySymbol}</span>
                          <input
                            type="number"
                            step="any"
                            inputMode="decimal"
                            pattern="[0-9]*"
                            className="w-20 h-7 px-1.5 text-right text-xs font-mono font-bold rounded-[6px] tabular-nums bg-secondary/50 border border-foreground/50 focus:border-foreground focus:outline-none text-foreground"
                            value={editingBudgets[cat.id]}
                            onChange={(e) => handleBudgetChange(cat.id, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                handleBudgetChange(cat.id, budgetAmount.toString())
                                setActiveEditingId(null)
                              }
                            }}
                            autoFocus
                          />
                        </div>
                        <button 
                          type="submit"
                          className="h-7 w-7 rounded-[6px] border border-border bg-card hover:bg-emerald-500/20 hover:text-emerald-500 hover:border-emerald-500/40 flex items-center justify-center cursor-pointer transition-colors"
                          title="Save"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button 
                          type="button"
                          className="h-7 w-7 rounded-[6px] border border-border bg-card hover:bg-destructive/20 hover:text-destructive flex items-center justify-center cursor-pointer transition-colors"
                          onClick={() => {
                            handleBudgetChange(cat.id, budgetAmount.toString())
                            setActiveEditingId(null)
                          }}
                          title="Cancel"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </form>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[9px] font-mono text-muted-foreground uppercase">
                    <span>{isProfitable ? "Surplus" : "Budget Usage"}</span>
                    <span className={cn(isProfitable ? "text-emerald-500 font-bold" : isOverBudget ? "text-rose-400 font-bold" : "")}>
                      {isProfitable ? `+${progressPercent.toFixed(0)}% surplus` : `${progressPercent.toFixed(0)}% used`}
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
                        className={cn("h-full rounded-full transition-all duration-500", isOverBudget ? "bg-rose-500" : "bg-foreground/85")}
                        style={{ width: `${Math.min(100, progressPercent)}%` }}
                      />
                    )}
                  </div>

                  {/* Per-category Rollover Toggle */}
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => handleToggleRollover(cat.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] border text-[9px] font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer",
                        isRolloverEnabled
                          ? "bg-foreground/10 border-foreground/30 text-foreground"
                          : "bg-transparent border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground hover:border-foreground/25 dark:hover:border-white/[0.16]"
                      )}
                      title="Carry unused balance from previous cycle into this budget"
                    >
                      <RotateCw className={cn("h-2.5 w-2.5", isRolloverEnabled && "text-emerald-400")} />
                      <span>Rollover {isRolloverEnabled ? "On" : "Off"}</span>
                    </button>
                    {isRolloverEnabled && rolloverCarry === 0 && (
                      <span className="text-[9px] font-mono text-muted-foreground/70">
                        {currencySymbol}0 carry
                      </span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Tilt>
          )
        })}
      </div>
      ) : (
      /* CASH POCKETS / SINKING FUNDS TAB */
      <div className="space-y-5 pb-10">
        {/* Pockets Summary Telemetry Strip */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="p-3.5 sm:p-5 rounded-[12px] bg-card/40 border border-border dark:border-white/[0.08] flex flex-col justify-between gap-2">
            <span className="text-[8.5px] sm:text-[9px] font-mono uppercase tracking-[0.14em] text-muted-foreground block">
              Saved
            </span>
            <div className="text-lg sm:text-2xl font-mono font-bold text-foreground tabular-nums truncate">
              <PrivacyValue>
                <CurrencyFigure amount={pocketsSummary.totalSaved} symbol={currencySymbol} size="md" animate />
              </PrivacyValue>
            </div>
          </div>
          <div className="p-3.5 sm:p-5 rounded-[12px] bg-card/40 border border-border dark:border-white/[0.08] flex flex-col justify-between gap-2">
            <span className="text-[8.5px] sm:text-[9px] font-mono uppercase tracking-[0.14em] text-muted-foreground block">
              Targets
            </span>
            <div className="text-lg sm:text-2xl font-mono font-bold text-foreground tabular-nums truncate">
              <PrivacyValue>
                <CurrencyFigure amount={pocketsSummary.totalTarget} symbol={currencySymbol} size="md" animate />
              </PrivacyValue>
            </div>
          </div>
          <div className="p-3.5 sm:p-5 rounded-[12px] bg-card/40 border border-border dark:border-white/[0.08] flex flex-col justify-between gap-2">
            <span className="text-[8.5px] sm:text-[9px] font-mono uppercase tracking-[0.14em] text-muted-foreground block">
              Per Cycle
            </span>
            <div className="text-lg sm:text-2xl font-mono font-bold text-emerald-400 tabular-nums truncate">
              <PrivacyValue>
                <CurrencyFigure amount={pocketsSummary.totalMonthly} symbol={currencySymbol} size="md" animate />
              </PrivacyValue>
            </div>
          </div>
        </div>

        {/* Pockets Grid */}
        <div className="grid gap-4 md:gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            onClick={openCreatePocketDrawer}
            className="border border-dashed border-border hover:border-foreground/40 hover:bg-secondary/10 transition-all p-4 md:p-10 flex flex-row md:flex-col items-center justify-center gap-3 md:gap-0 text-left md:text-center cursor-pointer min-h-[68px] md:min-h-[210px] rounded-[12px] group"
          >
            <Plus className="h-5 w-5 md:h-8 md:w-8 text-muted-foreground group-hover:text-foreground group-hover:scale-110 transition-all md:mb-3 shrink-0" />
            <div>
              <span className="text-xs font-bold uppercase tracking-widest font-mono block">Create Cash Pocket</span>
              <span className="text-[9px] text-muted-foreground uppercase mt-0.5 block">Sinking fund for irregular goals</span>
            </div>
          </button>

          {pockets.map((pocket) => {
            const pct = pocket.targetAmount > 0 ? Math.min(100, (pocket.savedAmount / pocket.targetAmount) * 100) : 0
            const remaining = Math.max(0, pocket.targetAmount - pocket.savedAmount)
            const cyclesLeft = pocket.monthlyContribution > 0 && remaining > 0
              ? Math.ceil(remaining / pocket.monthlyContribution)
              : null
            const isFunded = remaining <= 0 && pocket.targetAmount > 0
            const isAdjusting = customAdjustPocketId === pocket.id

            return (
              <Tilt key={pocket.id} rotationFactor={5} className="relative overflow-hidden flex flex-col group transition-shadow hover:shadow-lg md:min-h-[210px]">
                <CardHeader className="p-4 sm:p-5 pb-2.5 z-10">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: pocket.color || "#10B981" }}
                      />
                      <CardTitle className="text-xs sm:text-sm font-bold uppercase tracking-tight truncate font-sans text-foreground">
                        {pocket.name}
                      </CardTitle>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditPocketDrawer(pocket)}
                        className="p-1.5 rounded-[6px] text-muted-foreground hover:text-foreground hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                        title="Edit pocket"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePocket(pocket.id, pocket.name)}
                        className="p-1.5 rounded-[6px] text-muted-foreground hover:text-destructive hover:bg-destructive/15 transition-colors cursor-pointer"
                        title="Delete pocket"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="p-4 sm:p-5 pt-0 flex-1 flex flex-col justify-between gap-3.5 z-10">
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2 font-mono">
                      <span className="text-xl sm:text-2xl font-bold text-foreground tabular-nums">
                        <PrivacyValue>{currencySymbol}{pocket.savedAmount.toFixed(0)}</PrivacyValue>
                      </span>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        of <PrivacyValue>{currencySymbol}{pocket.targetAmount.toFixed(0)}</PrivacyValue>
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[9px] font-mono uppercase text-muted-foreground">
                        <span>
                          {isFunded
                            ? "Goal Funded"
                            : cyclesLeft
                              ? `~${cyclesLeft} cycle${cyclesLeft === 1 ? "" : "s"} left`
                              : `${currencySymbol}${remaining.toFixed(0)} remaining`}
                        </span>
                        <span className={cn("font-bold", isFunded ? "text-emerald-400" : "text-foreground/80")}>
                          {pct.toFixed(0)}%
                        </span>
                      </div>
                      <div className="relative w-full h-2 surface-well rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: isFunded ? "#10b981" : (pocket.color || "#10b981"),
                          }}
                        />
                      </div>
                    </div>

                    {(pocket.monthlyContribution > 0 || pocket.targetDate) && (
                      <div className="flex items-center justify-between text-[9.5px] font-mono text-muted-foreground pt-0.5">
                        {pocket.monthlyContribution > 0 ? (
                          <span>+{currencySymbol}{pocket.monthlyContribution.toFixed(0)} / cycle</span>
                        ) : <span />}
                        {pocket.targetDate && (
                          <span className="flex items-center gap-1">
                            <Calendar className="h-2.5 w-2.5" />
                            {pocket.targetDate}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quick Deposit / Withdraw Strip */}
                  {isAdjusting ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        const val = parseFloat(customAdjustAmt)
                        if (!isNaN(val) && val !== 0) {
                          handleAdjustPocketBalance(pocket.id, val)
                        }
                        setCustomAdjustPocketId(null)
                        setCustomAdjustAmt("")
                      }}
                      className="flex items-center gap-1.5 pt-1 border-t border-border dark:border-white/[0.06]"
                    >
                      <input
                        type="number"
                        step="any"
                        placeholder="+50 or -25"
                        value={customAdjustAmt}
                        onChange={(e) => setCustomAdjustAmt(e.target.value)}
                        autoFocus
                        className="flex-1 h-8 px-2.5 rounded-[7px] bg-foreground/[0.04] dark:bg-white/[0.04] border border-border dark:border-white/[0.12] text-xs font-mono text-foreground focus:outline-none focus:border-foreground/50"
                      />
                      <button
                        type="submit"
                        className="h-8 px-2.5 rounded-[7px] bg-foreground text-background text-[10px] font-mono font-bold uppercase cursor-pointer"
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomAdjustPocketId(null)
                          setCustomAdjustAmt("")
                        }}
                        className="h-8 w-8 rounded-[7px] border border-border dark:border-white/[0.1] flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-border dark:border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => handleAdjustPocketBalance(pocket.id, 50)}
                        className="h-7 rounded-[7px] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-emerald-500/15 border border-border dark:border-white/[0.08] hover:border-emerald-500/30 text-[10px] font-mono font-bold text-foreground/85 hover:text-emerald-400 transition-colors cursor-pointer"
                      >
                        +{currencySymbol}50
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdjustPocketBalance(pocket.id, 100)}
                        className="h-7 rounded-[7px] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-emerald-500/15 border border-border dark:border-white/[0.08] hover:border-emerald-500/30 text-[10px] font-mono font-bold text-foreground/85 hover:text-emerald-400 transition-colors cursor-pointer"
                      >
                        +{currencySymbol}100
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomAdjustPocketId(pocket.id)
                          setCustomAdjustAmt("")
                        }}
                        className="h-7 rounded-[7px] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.08] dark:hover:bg-white/[0.08] border border-border dark:border-white/[0.08] text-[10px] font-mono font-bold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      >
                        ± Custom
                      </button>
                    </div>
                  )}
                </CardContent>
              </Tilt>
            )
          })}
        </div>
      </div>
      )}

        </motion.div>
      )}

      {/* Native Draggable Bottom Drawer for Create/Edit Cash Pocket */}
      {mounted && typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {isPocketDrawerOpen && (
            <motion.div
              key="pocket-drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setIsPocketDrawerOpen(false)}
              className="fixed inset-0 z-[100020] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            >
              <motion.div
                key="pocket-drawer-sheet"
                initial={{ y: "100%", opacity: 0.96 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: "100%", opacity: 0 }}
                transition={{ duration: 0.36, ease: BLENDER_EASE }}
                drag="y"
                dragListener={false}
                dragControls={pocketDragControls}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.55 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 85 || info.velocity.y > 260) {
                    setIsPocketDrawerOpen(false)
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md bg-popover dark:bg-[#101015] border-t sm:border border-border dark:border-white/[0.12] rounded-t-2xl sm:rounded-2xl shadow-[0_-16px_48px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col overflow-hidden max-h-[88dvh]"
              >
                <div
                  onPointerDown={(e) => pocketDragControls.start(e)}
                  className="w-full flex justify-center pt-2.5 pb-1.5 cursor-grab active:cursor-grabbing select-none shrink-0 touch-none"
                >
                  <div className="w-12 h-1 bg-foreground/20 dark:bg-white/[0.22] rounded-full" />
                </div>

                <div className="px-5 pb-3.5 pt-1 border-b border-border dark:border-white/[0.08] flex items-center justify-between shrink-0">
                  <div>
                    <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
                      {editingPocketId ? "Edit Cash Pocket" : "New Cash Pocket"}
                    </h3>
                    <p className="text-[10px] text-muted-foreground font-sans mt-0.5">
                      Set aside funds for irregular or upcoming goals.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsPocketDrawerOpen(false)}
                    className="h-9 w-9 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] hover:bg-white/[0.1] border border-border dark:border-white/[0.08] flex items-center justify-center cursor-pointer"
                  >
                    <X className="h-4 w-4 text-muted-foreground hover:text-foreground" />
                  </button>
                </div>

                <form onSubmit={handleSavePocket} className="p-5 space-y-4 overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                  <div className="space-y-1.5">
                    <Label htmlFor="pocketName" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      Pocket Name
                    </Label>
                    <Input
                      id="pocketName"
                      placeholder="e.g. Emergency Fund, Car Tax, Summer Trip"
                      value={pocketName}
                      onChange={(e) => setPocketName(e.target.value)}
                      required
                      className="h-10 rounded-[8px] bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.1] text-base sm:text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="pocketTarget" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                        Target ({currencySymbol})
                      </Label>
                      <Input
                        id="pocketTarget"
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="1500"
                        value={pocketTarget}
                        onChange={(e) => setPocketTarget(e.target.value)}
                        required
                        className="h-10 rounded-[8px] bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.1] text-base sm:text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pocketSaved" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                        Saved So Far ({currencySymbol})
                      </Label>
                      <Input
                        id="pocketSaved"
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="0"
                        value={pocketSaved}
                        onChange={(e) => setPocketSaved(e.target.value)}
                        className="h-10 rounded-[8px] bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.1] text-base sm:text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="pocketMonthly" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                        Per Cycle ({currencySymbol})
                      </Label>
                      <Input
                        id="pocketMonthly"
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="150"
                        value={pocketMonthly}
                        onChange={(e) => setPocketMonthly(e.target.value)}
                        className="h-10 rounded-[8px] bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.1] text-base sm:text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pocketDate" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                        Target Date (Opt)
                      </Label>
                      <Input
                        id="pocketDate"
                        type="date"
                        value={pocketDate}
                        onChange={(e) => setPocketDate(e.target.value)}
                        className="h-10 rounded-[8px] bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.1] text-base sm:text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      Accent Color
                    </Label>
                    <div className="flex gap-2.5">
                      {["#10B981", "#3B82F6", "#F59E0B", "#A855F7", "#F43F5E", "#94A3B8"].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setPocketColor(c)}
                          className={cn(
                            "h-6 w-6 rounded-full border transition-transform cursor-pointer",
                            pocketColor === c ? "scale-125 border-white ring-2 ring-white/30" : "border-transparent opacity-75"
                          )}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="w-full h-11 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 font-mono text-xs font-bold uppercase tracking-wider cursor-pointer"
                  >
                    {editingPocketId ? "Save Changes" : "Create Cash Pocket"}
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
        visible={activeTab === "limits"}
      />
    </SwipeCycleWrapper>
  )
}
