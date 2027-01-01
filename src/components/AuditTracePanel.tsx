"use client"

import React, { useState, useEffect, useMemo } from "react"
import { createPortal } from "react-dom"
import { useSystem } from "@/lib/SystemContext"
import { EditTransactionSheet } from "@/components/EditSheets"
import { motion, AnimatePresence } from "framer-motion"
import {
  X,
  Trash2,
  History,
  Scissors,
  Receipt,
  Plus,
  Check,
  ChevronDown,
  AlertTriangle,
  Flame,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { MerchantTile } from "@/components/ui/merchant-tile"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { CollapsibleSection } from "@/components/ui/collapsible-section"
import { enrichMerchant } from "@/lib/merchant-enrichment"

interface AuditTracePanelProps {
  expenses: any[]
  categories: any[]
}

interface SplitSlice {
  id: string
  amount: string
  categoryId: string
}

export const AuditTracePanel = React.memo(function AuditTracePanel({ expenses, categories }: AuditTracePanelProps) {
  const {
    isAuditPanelOpen,
    setAuditPanelOpen,
    activeTransactionId,
    setActiveTransactionId,
    refreshData,
    currencySymbol,
    user,
    isPro,
  } = useSystem()
  const [isEditing, setIsEditing] = useState(false)

  const [isRecategorizeOpen, setIsRecategorizeOpen] = useState(false)
  const [isSplitOpen, setIsSplitOpen] = useState(false)
  const [isOffsetOpen, setIsOffsetOpen] = useState(false)
  const [splitSlices, setSplitSlices] = useState<SplitSlice[]>([])
  const [selectedInflowId, setSelectedInflowId] = useState<string | null>(null)
  const [manualOffsetAmount, setManualOffsetAmount] = useState("")
  const [isMutating, setIsMutating] = useState(false)
  const [localAnomaly, setLocalAnomaly] = useState<boolean | null>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const activeTx = expenses.find((e) => String(e.id) === String(activeTransactionId))
  const activeAmountNum = parseFloat(activeTx?.amount || "0") || 0
  const isOutflow = activeAmountNum < 0
  const absAmount = Math.abs(activeAmountNum)
  const isAnomaly = localAnomaly !== null ? localAnomaly : Boolean(activeTx?.is_anomaly)

  const merchantStats = useMemo(() => {
    if (!activeTx?.merchant) return null
    const targetName = enrichMerchant(activeTx.merchant).displayName.toLowerCase()
    const matches = expenses.filter(
      (e) => enrichMerchant(e.merchant).displayName.toLowerCase() === targetName
    )
    const count = matches.length
    const totalAbs = matches.reduce((sum, e) => sum + Math.abs(parseFloat(e.amount) || 0), 0)
    const avg = count > 0 ? totalAbs / count : 0
    return { count, totalAbs, avg, displayName: enrichMerchant(activeTx.merchant).displayName }
  }, [activeTx, expenses])

  // Candidate inflows within ±14 days for reimbursement offset
  const candidateReimbursements = useMemo(() => {
    if (!activeTx || !isOutflow) return []
    const txTime = new Date(activeTx.date).getTime()
    const FOURTEEN_DAYS = 14 * 24 * 60 * 60 * 1000
    return expenses
      .filter((e) => {
        if (String(e.id) === String(activeTx.id)) return false
        const amt = parseFloat(e.amount) || 0
        if (amt <= 0 || amt > absAmount + 0.01) return false
        const diff = Math.abs(new Date(e.date).getTime() - txTime)
        return diff <= FOURTEEN_DAYS
      })
      .sort((a, b) => Math.abs(new Date(a.date).getTime() - txTime) - Math.abs(new Date(b.date).getTime() - txTime))
      .slice(0, 6)
  }, [activeTx, isOutflow, absAmount, expenses])

  // Reset sub-panels whenever active transaction changes
  useEffect(() => {
    setIsRecategorizeOpen(false)
    setIsSplitOpen(false)
    setIsOffsetOpen(false)
    setSelectedInflowId(null)
    setManualOffsetAmount("")
    setLocalAnomaly(null)
    if (activeTx && parseFloat(activeTx.amount) < 0) {
      const half = (Math.abs(parseFloat(activeTx.amount)) / 2).toFixed(2)
      const rest = (Math.abs(parseFloat(activeTx.amount)) - parseFloat(half)).toFixed(2)
      const defaultCat = activeTx.category_id ? String(activeTx.category_id) : ""
      setSplitSlices([
        { id: "slice-1", amount: half, categoryId: defaultCat },
        { id: "slice-2", amount: rest, categoryId: "" },
      ])
    }
  }, [activeTransactionId])

  const closePanel = () => {
    setAuditPanelOpen(false)
    setActiveTransactionId(null)
  }

  const deleteTx = async () => {
    if (!activeTx || isMutating) return
    setIsMutating(true)
    const { error } = await supabase.from("tracker_expense").delete().eq("id", activeTx.id)
    setIsMutating(false)
    if (error) {
      toast.error("Failed to delete transaction")
      return
    }
    toast.success("Transaction deleted")
    closePanel()
    refreshData()
  }

  const handleToggleAnomaly = async () => {
    if (!activeTx || isMutating) return
    const nextVal = !isAnomaly
    setLocalAnomaly(nextVal)
    const { error } = await supabase
      .from("tracker_expense")
      .update({ is_anomaly: nextVal })
      .eq("id", activeTx.id)

    if (error) {
      setLocalAnomaly(!nextVal)
      toast.error("Failed to update anomaly status")
      return
    }

    toast.success(
      nextVal
        ? "Marked as one-off anomaly (excluded from daily burn)"
        : "Included back in daily burn calculation"
    )
    refreshData()
  }

  const handleCategoryChange = async (catId: number | null) => {
    if (!activeTx) return
    const { error } = await supabase
      .from("tracker_expense")
      .update({ category_id: catId })
      .eq("id", activeTx.id)

    if (error) {
      toast.error("Failed to update category")
      return
    }

    toast.success("Category updated")
    setIsRecategorizeOpen(false)
    refreshData()
  }

  // Split execution: updates original row to slice 1, inserts slices 2..N atomically
  const splitAllocated = splitSlices.reduce((s, sl) => s + (parseFloat(sl.amount) || 0), 0)
  const splitRemaining = Number((absAmount - splitAllocated).toFixed(2))
  const isSplitValid =
    splitSlices.length >= 2 &&
    Math.abs(splitRemaining) <= 0.01 &&
    splitSlices.every((sl) => (parseFloat(sl.amount) || 0) > 0)

  const handleConfirmSplit = async () => {
    if (!activeTx || !isSplitValid || isMutating) return
    setIsMutating(true)
    try {
      const targetUserId = user?.id || (await supabase.auth.getUser()).data.user?.id
      const baseRaw = activeTx.raw_text || activeTx.merchant
      const first = splitSlices[0]
      const { error: updErr } = await supabase
        .from("tracker_expense")
        .update({
          amount: -Math.abs(parseFloat(first.amount)),
          category_id: first.categoryId ? parseInt(first.categoryId, 10) : null,
          raw_text: `${baseRaw} [SPLIT 1/${splitSlices.length}]`,
        })
        .eq("id", activeTx.id)

      if (updErr) throw updErr

      const inserts = splitSlices.slice(1).map((sl, idx) => ({
        user_id: targetUserId,
        merchant: activeTx.merchant,
        amount: -Math.abs(parseFloat(sl.amount)),
        date: activeTx.date,
        category_id: sl.categoryId ? parseInt(sl.categoryId, 10) : null,
        source: "SPLIT",
        raw_text: `${baseRaw} [SPLIT ${idx + 2}/${splitSlices.length}]`,
        is_anomaly: Boolean(activeTx.is_anomaly),
      }))

      const { error: insErr } = await supabase.from("tracker_expense").insert(inserts)
      if (insErr) throw insErr

      toast.success(`Split into ${splitSlices.length} entries`)
      setIsSplitOpen(false)
      refreshData()
    } catch (err: any) {
      toast.error(err.message || "Failed to split transaction")
    } finally {
      setIsMutating(false)
    }
  }

  // Reimbursement Offset execution
  const selectedInflow = candidateReimbursements.find((e) => String(e.id) === String(selectedInflowId))
  const activeOffsetAmount = selectedInflow
    ? Math.abs(parseFloat(selectedInflow.amount) || 0)
    : Math.max(0, parseFloat(manualOffsetAmount) || 0)
  const netAfterOffset = Math.max(0, Number((absAmount - activeOffsetAmount).toFixed(2)))

  const handleApplyOffset = async () => {
    if (!activeTx || activeOffsetAmount <= 0 || activeOffsetAmount > absAmount + 0.01 || isMutating) {
      toast.error("Select a reimbursement or enter a valid offset amount.")
      return
    }
    setIsMutating(true)
    try {
      const baseRaw = activeTx.raw_text || activeTx.merchant
      const tag = selectedInflow
        ? `[OFFSET +${currencySymbol}${activeOffsetAmount.toFixed(2)} FROM ${enrichMerchant(selectedInflow.merchant).displayName.toUpperCase()}]`
        : `[OFFSET +${currencySymbol}${activeOffsetAmount.toFixed(2)}]`

      if (netAfterOffset <= 0.009) {
        const { error: delExpErr } = await supabase.from("tracker_expense").delete().eq("id", activeTx.id)
        if (delExpErr) throw delExpErr
        if (selectedInflow) {
          await supabase.from("tracker_expense").delete().eq("id", selectedInflow.id)
        }
        toast.success("100% reimbursed — expense & payback netted to €0")
        closePanel()
      } else {
        const { error: updErr } = await supabase
          .from("tracker_expense")
          .update({
            amount: -netAfterOffset,
            raw_text: `${baseRaw} ${tag}`,
          })
          .eq("id", activeTx.id)
        if (updErr) throw updErr

        if (selectedInflow) {
          const { error: delInErr } = await supabase
            .from("tracker_expense")
            .delete()
            .eq("id", selectedInflow.id)
          if (delInErr) throw delInErr
        }

        toast.success(`Done. This expense now counts -${currencySymbol}${netAfterOffset.toFixed(2)}`)
        setIsOffsetOpen(false)
      }

      refreshData()
    } catch (err: any) {
      toast.error(err.message || "Failed to apply reimbursement offset")
    } finally {
      setIsMutating(false)
    }
  }

  if (!activeTx && isAuditPanelOpen) return null

  const category = categories.find((c) => c.id === activeTx?.category_id)
  const formattedDate = activeTx?.date
    ? new Date(activeTx.date).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : ""

  if (!mounted) return null

  // Fixing a wrong entry is free. The analysis tools around it are PRO.
  if (isAuditPanelOpen && activeTx && (!isPro || isEditing)) {
    return <EditTransactionSheet key={activeTx.id} tx={activeTx} onClose={() => { setIsEditing(false); closePanel() }} onSaved={refreshData} />
  }

  return createPortal(
    <AnimatePresence>
      {isAuditPanelOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closePanel}
            className="fixed inset-0 bg-black/65 backdrop-blur-xs z-[100004]"
          />

          <motion.aside
            initial={{ y: "100%", opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0.9 }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="fixed bottom-0 left-0 right-0 md:top-0 md:left-auto md:w-[440px] max-h-[90dvh] md:max-h-none bg-popover dark:bg-[#0e0e12] border-t md:border-t-0 md:border-l border-border dark:border-white/[0.12] rounded-t-2xl md:rounded-none z-[100005] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Mobile Drag Handle */}
            <div className="md:hidden w-full flex justify-center pt-2.5 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-foreground/20 dark:bg-white/[0.2]" />
            </div>

            <div className="flex flex-col h-full min-h-0">
              {/* Clean Header */}
              <div className="shrink-0 px-5 pt-3 pb-5 md:p-6 border-b border-border dark:border-white/[0.08] space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <MerchantTile
                      merchant={activeTx?.merchant}
                      categoryColor={category?.color}
                      isIncome={activeAmountNum > 0}
                      size="lg"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground truncate leading-tight">
                        {enrichMerchant(activeTx?.merchant).displayName}
                      </h2>
                      <p className="text-xs text-muted-foreground font-sans">{formattedDate}</p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={closePanel}
                    className="h-9 w-9 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] hover:bg-white/[0.1] border border-border dark:border-white/[0.08] shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                {/* Amount + Directly Tappable Category Pill */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <CurrencyFigure
                    amount={activeAmountNum}
                    symbol={currencySymbol}
                    signed={activeAmountNum > 0}
                    size="lg"
                    className={cn(
                      "text-2xl sm:text-3xl font-bold tracking-tight",
                      activeAmountNum > 0 ? "text-emerald-500" : "text-foreground"
                    )}
                  />

                  <button
                    type="button"
                    onClick={() => {
                      setIsRecategorizeOpen((prev) => !prev)
                      setIsSplitOpen(false)
                      setIsOffsetOpen(false)
                    }}
                    className={cn(
                      "h-9 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-2 transition-all cursor-pointer",
                      isRecategorizeOpen
                        ? "bg-foreground text-background border-foreground"
                        : "bg-foreground/[0.04] dark:bg-white/[0.05] border-border dark:border-white/[0.12] text-foreground hover:bg-foreground/[0.08] dark:hover:bg-white/[0.09]"
                    )}
                    title="Tap to change category"
                  >
                    {category && (
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: category.color }}
                      />
                    )}
                    <span className="truncate max-w-[140px]">{category?.name || "Uncategorized"}</span>
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 opacity-60 transition-transform shrink-0",
                        isRecategorizeOpen && "rotate-180"
                      )}
                    />
                  </button>
                </div>
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 md:p-5 flex flex-col">
                {/* Inline Category Picker (Opens when tapping the Category pill above) */}
                <CollapsibleSection open={isRecategorizeOpen}>
                  <div className="mb-3 p-4 rounded-xl border border-border dark:border-white/[0.12] bg-foreground/[0.03] dark:bg-white/[0.03] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-foreground">Choose Category</span>
                      <button
                        type="button"
                        onClick={() => setIsRecategorizeOpen(false)}
                        className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleCategoryChange(null)}
                        className={cn(
                          "px-3 py-2.5 rounded-lg border text-xs font-medium text-left truncate transition-all cursor-pointer",
                          !activeTx?.category_id
                            ? "border-foreground bg-foreground text-background"
                            : "border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] text-muted-foreground"
                        )}
                      >
                        Uncategorized
                      </button>
                      {categories.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleCategoryChange(c.id)}
                          className={cn(
                            "px-3 py-2.5 rounded-lg border text-xs font-medium text-left truncate flex items-center gap-2 transition-all cursor-pointer",
                            c.id === activeTx?.category_id
                              ? "border-foreground bg-foreground text-background"
                              : "border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] text-foreground"
                          )}
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: c.color }}
                          />
                          <span className="truncate">{c.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </CollapsibleSection>

                {/* Primary Outflow Tools: Split Expense & Paid back */}
                {isOutflow && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSplitOpen((prev) => !prev)
                        setIsOffsetOpen(false)
                        setIsRecategorizeOpen(false)
                      }}
                      className={cn(
                        "h-11 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer",
                        isSplitOpen
                          ? "bg-foreground text-background border-foreground"
                          : "bg-foreground/[0.03] dark:bg-white/[0.04] border-border dark:border-white/[0.1] text-foreground hover:bg-foreground/[0.07] dark:hover:bg-white/[0.08]"
                      )}
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      <span>Split Expense</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsOffsetOpen((prev) => !prev)
                        setIsSplitOpen(false)
                        setIsRecategorizeOpen(false)
                      }}
                      className={cn(
                        "h-11 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer",
                        isOffsetOpen
                          ? "bg-emerald-500 text-black border-emerald-500"
                          : "bg-foreground/[0.03] dark:bg-white/[0.04] border-border dark:border-white/[0.1] text-foreground hover:bg-foreground/[0.07] dark:hover:bg-white/[0.08]"
                      )}
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      <span>
                        Paid back
                        {candidateReimbursements.length > 0 ? ` (${candidateReimbursements.length})` : ""}
                      </span>
                    </button>
                  </div>
                )}

                {/* Inline Collapsible: Split Transaction Across Categories */}
                <CollapsibleSection open={isSplitOpen && isOutflow}>
                  <div className="mt-3 p-4 rounded-xl surface-instrument border border-border dark:border-white/[0.12] space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground flex items-center gap-1.5">
                        <Scissors className="h-3.5 w-3.5" /> Split {currencySymbol}
                        {absAmount.toFixed(2)}
                      </span>
                      <span
                        className={cn(
                          "text-[11px] font-mono font-bold",
                          Math.abs(splitRemaining) <= 0.01 ? "text-emerald-500" : "text-amber-400"
                        )}
                      >
                        {Math.abs(splitRemaining) <= 0.01
                          ? "Balanced"
                          : `Left: ${currencySymbol}${splitRemaining.toFixed(2)}`}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {splitSlices.map((slice) => (
                        <div key={slice.id} className="flex items-center gap-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={slice.amount}
                            onChange={(e) => {
                              const val = e.target.value
                              setSplitSlices((prev) =>
                                prev.map((s) => (s.id === slice.id ? { ...s, amount: val } : s))
                              )
                            }}
                            className="w-24 h-10 px-2.5 rounded-lg bg-foreground/[0.04] dark:bg-white/[0.04] border border-border dark:border-white/[0.12] text-base sm:text-xs font-mono font-bold text-foreground focus:outline-none focus:border-foreground"
                          />
                          <Select
                            value={slice.categoryId || "__uncategorized__"}
                            onValueChange={(val) => {
                              const nextVal = !val || val === "__uncategorized__" ? "" : String(val)
                              setSplitSlices((prev) =>
                                prev.map((s) => (s.id === slice.id ? { ...s, categoryId: nextVal } : s))
                              )
                            }}
                          >
                            <SelectTrigger className="flex-1 h-10 px-3">
                              <SelectValue>
                                {slice.categoryId
                                  ? categories.find((c) => String(c.id) === slice.categoryId)?.name || "Uncategorized"
                                  : "Uncategorized"}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__uncategorized__">
                                Uncategorized
                              </SelectItem>
                              {categories.map((c) => (
                                <SelectItem key={c.id} value={String(c.id)}>
                                  {c.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {splitSlices.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setSplitSlices((prev) => prev.filter((s) => s.id !== slice.id))
                              }
                              className="h-9 w-9 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          setSplitSlices((prev) => [
                            ...prev,
                            {
                              id: `slice-${Date.now()}`,
                              amount: Math.max(0, splitRemaining).toFixed(2),
                              categoryId: "",
                            },
                          ])
                        }
                        className="h-10 rounded-lg border-border dark:border-white/[0.12] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.08] dark:hover:bg-white/[0.08] text-xs font-medium px-3 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" /> Add part
                      </Button>
                      <Button
                        type="button"
                        disabled={!isSplitValid || isMutating}
                        onClick={handleConfirmSplit}
                        className="flex-1 h-10 rounded-lg bg-foreground text-background hover:bg-foreground/90 text-xs font-semibold cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5 mr-1" />
                        {isMutating ? "Splitting..." : "Apply Split"}
                      </Button>
                    </div>
                  </div>
                </CollapsibleSection>

                {/* Inline Collapsible: Reimbursement Offset */}
                <CollapsibleSection open={isOffsetOpen && isOutflow}>
                  <div className="mt-3 p-4 rounded-xl surface-instrument border border-emerald-500/30 space-y-3 text-xs">
                    <div>
                      <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
                        <Receipt className="h-3.5 w-3.5" /> Paid back
                      </span>
                      <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                        Someone sent you their share (MB WAY, Revolut)? Take it off this expense.
                      </p>
                    </div>

                    {candidateReimbursements.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[10px] font-mono uppercase text-muted-foreground font-semibold">
                          Recent Inflows (±14d)
                        </span>
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {candidateReimbursements.map((inflow) => {
                            const isSelected = String(selectedInflowId) === String(inflow.id)
                            return (
                              <button
                                key={inflow.id}
                                type="button"
                                onClick={() => {
                                  setSelectedInflowId(isSelected ? null : String(inflow.id))
                                  setManualOffsetAmount("")
                                }}
                                className={cn(
                                  "w-full p-2.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-all cursor-pointer",
                                  isSelected
                                    ? "bg-emerald-500/15 border-emerald-500/60 text-foreground"
                                    : "bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.08] hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] text-muted-foreground"
                                )}
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-foreground truncate">
                                    {enrichMerchant(inflow.merchant).displayName}
                                  </p>
                                  <p className="text-[10px] text-muted-foreground">
                                    {new Date(inflow.date).toLocaleDateString("en-GB", {
                                      day: "2-digit",
                                      month: "short",
                                    })}
                                  </p>
                                </div>
                                <span className="text-xs font-mono font-bold text-emerald-400 shrink-0 num-tabular">
                                  +{currencySymbol}
                                  {Math.abs(parseFloat(inflow.amount)).toFixed(2)}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1">
                      <span className="text-[10px] font-mono uppercase text-muted-foreground font-semibold">
                        Or Custom Payback ({currencySymbol})
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={absAmount}
                        placeholder="e.g. 25.00"
                        value={manualOffsetAmount}
                        onChange={(e) => {
                          setSelectedInflowId(null)
                          setManualOffsetAmount(e.target.value)
                        }}
                        className="w-full h-10 px-3 rounded-lg bg-foreground/[0.04] dark:bg-white/[0.04] border border-border dark:border-white/[0.12] text-base sm:text-xs font-mono text-foreground focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    {activeOffsetAmount > 0 && (
                      <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">New net spend</span>
                        <span className="font-mono font-bold text-foreground num-tabular">
                          -{currencySymbol}
                          {netAfterOffset.toFixed(2)}
                        </span>
                      </div>
                    )}

                    <Button
                      type="button"
                      disabled={activeOffsetAmount <= 0 || isMutating}
                      onClick={handleApplyOffset}
                      className="w-full h-10 rounded-lg bg-emerald-500 text-black hover:bg-emerald-400 text-xs font-semibold cursor-pointer"
                    >
                      {isMutating ? "Applying..." : "Confirm"}
                    </Button>
                  </div>
                </CollapsibleSection>

                {/* Merchant History Card */}
                {merchantStats && merchantStats.count > 0 && (
                  <div className={cn("rounded-xl surface-instrument p-4 space-y-3", isOutflow && "mt-3")}>
                    <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <History className="h-3.5 w-3.5" /> Merchant History
                      </span>
                      <span className="text-foreground font-mono text-xs font-semibold">
                        {merchantStats.count} {merchantStats.count === 1 ? "visit" : "visits"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-border dark:border-white/[0.08]">
                      <div>
                        <span className="text-[10px] font-mono uppercase text-muted-foreground block">
                          Total Volume
                        </span>
                        <CurrencyFigure
                          amount={merchantStats.totalAbs}
                          symbol={currencySymbol}
                          size="sm"
                          className="mt-0.5 text-foreground"
                        />
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] font-mono uppercase text-muted-foreground block">
                          Avg per Visit
                        </span>
                        <CurrencyFigure
                          amount={merchantStats.avg}
                          symbol={currencySymbol}
                          size="sm"
                          className="mt-0.5 text-foreground"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* One-Off Anomaly Toggle (Clean direct control for burn algorithm) */}
                {isOutflow && (
                  <button
                    type="button"
                    onClick={handleToggleAnomaly}
                    className={cn(
                      "mt-3 w-full p-3.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-all cursor-pointer",
                      isAnomaly
                        ? "bg-amber-500/10 border-amber-500/40"
                        : "surface-instrument hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04]"
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          "h-9 w-9 rounded-lg flex items-center justify-center shrink-0 border",
                          isAnomaly
                            ? "bg-amber-500/15 border-amber-500/40 text-amber-400"
                            : "bg-foreground/[0.04] dark:bg-white/[0.04] border-border dark:border-white/[0.08] text-muted-foreground"
                        )}
                      >
                        <Flame className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground">One-off</p>
                        <p className="text-[11px] text-muted-foreground leading-snug">
                          {isAnomaly
                            ? "Excluded from daily burn forecast"
                            : "Ignore this expense in your daily burn rate"}
                        </p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "text-[10px] font-mono font-bold uppercase px-2.5 py-1 rounded-full border shrink-0",
                        isAnomaly
                          ? "bg-amber-500/20 text-amber-400 border-amber-500/40"
                          : "bg-foreground/[0.04] dark:bg-white/[0.04] text-muted-foreground border-border dark:border-white/[0.08]"
                      )}
                    >
                      {isAnomaly ? "On" : "Off"}
                    </span>
                  </button>
                )}
              </div>

              {/* Clean Single-Action Footer */}
              <div className="shrink-0 px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-border dark:border-white/[0.08] bg-popover dark:bg-[#0c0c10] space-y-2">
                <Button type="button" variant="outline" onClick={() => setIsEditing(true)} className="w-full h-11 rounded-xl text-xs font-semibold cursor-pointer">
                  Edit amount or name
                </Button>
                <Button
                  type="button"
                  disabled={isMutating}
                  onClick={deleteTx}
                  variant="outline"
                  className="w-full h-11 rounded-xl text-xs font-semibold gap-2 border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive hover:text-white dark:border-destructive/30 dark:bg-destructive/10 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" /> Delete Transaction
                </Button>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body
  )
})
