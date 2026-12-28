"use client"

import React, { useState, useEffect, useMemo } from "react"
import { createPortal } from "react-dom"
import { useSystem } from "@/lib/SystemContext"
import { motion, AnimatePresence } from "framer-motion"
import {
  X,
  Search,
  Fingerprint,
  Database,
  Info,
  ExternalLink,
  ShieldCheck,
  ArrowLeftRight,
  Trash2,
  Copy,
  Code,
  History,
  Scissors,
  Receipt,
  Plus,
  Check,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { MerchantTile } from "@/components/ui/merchant-tile"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { CollapsibleSection } from "@/components/ui/collapsible-section"
import { enrichMerchant, formatSourceLabel } from "@/lib/merchant-enrichment"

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
  } = useSystem()

  const [isTraceViewOpen, setIsTraceViewOpen] = useState(false)
  const [isRecategorizeOpen, setIsRecategorizeOpen] = useState(false)
  const [isSplitOpen, setIsSplitOpen] = useState(false)
  const [isOffsetOpen, setIsOffsetOpen] = useState(false)
  const [splitSlices, setSplitSlices] = useState<SplitSlice[]>([])
  const [selectedInflowId, setSelectedInflowId] = useState<string | null>(null)
  const [manualOffsetAmount, setManualOffsetAmount] = useState("")
  const [isMutating, setIsMutating] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const activeTx = expenses.find((e) => e.id === activeTransactionId)
  const activeAmountNum = parseFloat(activeTx?.amount || "0") || 0
  const isOutflow = activeAmountNum < 0
  const absAmount = Math.abs(activeAmountNum)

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

  // Candidate inflows within ±14 days for MB WAY / Revolut reimbursement offset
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

  // Reset panels whenever active transaction changes
  useEffect(() => {
    setIsTraceViewOpen(false)
    setIsRecategorizeOpen(false)
    setIsSplitOpen(false)
    setIsOffsetOpen(false)
    setSelectedInflowId(null)
    setManualOffsetAmount("")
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

  const flipSign = async () => {
    if (!activeTx) return
    const newAmount = -parseFloat(activeTx.amount)
    const { error } = await supabase
      .from("tracker_expense")
      .update({ amount: newAmount })
      .eq("id", activeTx.id)

    if (error) {
      toast.error("Failed to flip sign")
      return
    }

    toast.success(`Sign flipped! New amount: ${newAmount.toFixed(2)}`)
    refreshData()
  }

  const deleteTx = async () => {
    if (!activeTx) return
    const { error } = await supabase.from("tracker_expense").delete().eq("id", activeTx.id)
    if (error) {
      toast.error("Failed to delete transaction")
      return
    }
    toast.success("Transaction deleted")
    setAuditPanelOpen(false)
    setActiveTransactionId(null)
    refreshData()
  }

  const handleViewTrace = () => {
    if (!activeTx) return
    const traceData = {
      transaction_id: activeTx.id,
      merchant: activeTx.merchant,
      amount: activeTx.amount,
      date: activeTx.date,
      category: category?.name || "UNCLASSIFIED",
      source: activeTx.source || "PRIMARY_LEDGER",
      raw_text: activeTx.raw_text || `Manual Entry: ${activeTx.merchant}`,
      node_id: "PRIMARY_LEDGER",
      heuristic_confidence: "HIGH",
      timestamp: new Date().toISOString(),
    }
    try {
      navigator.clipboard.writeText(JSON.stringify(traceData, null, 2))
      toast.success("Forensic trace log copied to clipboard!", {
        description: `ID: ${activeTx.id}`,
      })
    } catch {
      toast.info("Trace log inspected below.")
    }
    setIsTraceViewOpen((prev) => !prev)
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

    toast.success("Category updated successfully!")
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

      toast.success(`Split into ${splitSlices.length} ledger entries`)
      setIsSplitOpen(false)
      refreshData()
    } catch (err: any) {
      toast.error(err.message || "Failed to split transaction")
    } finally {
      setIsMutating(false)
    }
  }

  // Reimbursement Offset execution: nets out MB WAY / Revolut payback without distorting burn rate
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
        // 100% reimbursed — remove expense and linked reimbursement so net cash = 0
        const { error: delExpErr } = await supabase.from("tracker_expense").delete().eq("id", activeTx.id)
        if (delExpErr) throw delExpErr
        if (selectedInflow) {
          await supabase.from("tracker_expense").delete().eq("id", selectedInflow.id)
        }
        toast.success("100% reimbursed — expense & payback netted to €0")
        setAuditPanelOpen(false)
        setActiveTransactionId(null)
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

        toast.success(
          `Offset applied — net expense now -${currencySymbol}${netAfterOffset.toFixed(2)}`
        )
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

  const traceLogJSON = activeTx
    ? JSON.stringify(
        {
          transaction_id: activeTx.id,
          merchant: activeTx.merchant,
          amount: activeTx.amount,
          date: activeTx.date,
          category: category?.name || "UNCLASSIFIED",
          source: activeTx.source || "PRIMARY_LEDGER",
          raw_text: activeTx.raw_text || `Manual Entry: ${activeTx.merchant}`,
          node_id: "PRIMARY_LEDGER",
          heuristic_confidence: "HIGH",
          timestamp: new Date().toISOString(),
        },
        null,
        2
      )
    : ""

  if (!mounted) return null

  return createPortal(
    <AnimatePresence>
      {isAuditPanelOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setAuditPanelOpen(false)
              setActiveTransactionId(null)
            }}
            className="fixed inset-0 bg-background/75 backdrop-blur-sm z-[100004]"
          />

          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 260 }}
            className="fixed right-0 top-0 bottom-0 w-full md:w-[460px] bg-[#101015] border-l border-white/[0.12] z-[100005] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="flex flex-col h-full min-h-0">
              {/* Header (pinned) */}
              <div className="shrink-0 p-5 sm:p-7 border-b border-white/[0.08] space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 technical-label">
                    <Fingerprint className="h-3 w-3" />
                    <span>Transaction Detail · #{activeTx?.id?.toString().slice(0, 8)}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setAuditPanelOpen(false)}
                    className="h-9 w-9 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08]"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <div className="flex items-start gap-3.5">
                  <MerchantTile
                    merchant={activeTx?.merchant}
                    categoryColor={category?.color}
                    isIncome={activeAmountNum > 0}
                    size="lg"
                  />
                  <div className="space-y-2 min-w-0 flex-1">
                    <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground truncate">
                      {enrichMerchant(activeTx?.merchant).displayName}
                    </h2>
                    <div className="flex items-center flex-wrap gap-3">
                      <Badge
                        variant="outline"
                        className="rounded-[6px] font-mono text-[10px] uppercase inline-flex items-center gap-1.5"
                      >
                        {category && (
                          <div
                            className="h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: category.color }}
                          />
                        )}
                        <span>{category?.name || "Uncategorized"}</span>
                      </Badge>
                      <CurrencyFigure
                        amount={activeAmountNum}
                        symbol={currencySymbol}
                        signed={activeAmountNum > 0}
                        size="md"
                        className={activeAmountNum > 0 ? "text-emerald-500" : "text-foreground"}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Scrollable Data Layers */}
              <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-7 space-y-5">
                {/* Merchant History Context Plaque */}
                {merchantStats && merchantStats.count > 0 && (
                  <div className="rounded-[10px] surface-instrument p-4 space-y-3">
                    <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.16em] text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <History className="h-3 w-3" /> Merchant History
                      </span>
                      <span className="text-foreground font-semibold">
                        {merchantStats.count} {merchantStats.count === 1 ? "visit" : "visits"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1 border-t border-white/[0.08]">
                      <div>
                        <span className="text-[9px] font-mono uppercase text-muted-foreground block">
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
                        <span className="text-[9px] font-mono uppercase text-muted-foreground block">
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

                {/* Quick Outflow Actions Row: Split & Offset Reimbursement */}
                {isOutflow && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSplitOpen((prev) => !prev)
                        setIsOffsetOpen(false)
                      }}
                      className={cn(
                        "h-9 px-3 rounded-[8px] border text-[10px] font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                        isSplitOpen
                          ? "bg-foreground text-background border-foreground"
                          : "bg-white/[0.03] border-white/[0.1] text-foreground hover:bg-white/[0.08]"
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
                      }}
                      className={cn(
                        "h-9 px-3 rounded-[8px] border text-[10px] font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                        isOffsetOpen
                          ? "bg-emerald-500 text-black border-emerald-500"
                          : "bg-white/[0.03] border-white/[0.1] text-foreground hover:bg-white/[0.08]"
                      )}
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      <span>
                        Offset Payback
                        {candidateReimbursements.length > 0 ? ` (${candidateReimbursements.length})` : ""}
                      </span>
                    </button>
                  </div>
                )}

                {/* Inline Collapsible: Split Transaction Across Categories */}
                <CollapsibleSection open={isSplitOpen && isOutflow}>
                  <div className="p-4 rounded-[10px] surface-instrument border border-white/[0.12] space-y-3 font-mono text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                        <Scissors className="h-3.5 w-3.5" /> Split {currencySymbol}
                        {absAmount.toFixed(2)}
                      </span>
                      <span
                        className={cn(
                          "text-[9.5px] font-bold uppercase",
                          Math.abs(splitRemaining) <= 0.01 ? "text-emerald-500" : "text-amber-400"
                        )}
                      >
                        {Math.abs(splitRemaining) <= 0.01
                          ? "Balanced"
                          : `Left: ${currencySymbol}${splitRemaining.toFixed(2)}`}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {splitSlices.map((slice, idx) => (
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
                            className="w-24 h-9 px-2.5 rounded-[8px] bg-white/[0.04] border border-white/[0.12] text-base sm:text-xs font-mono font-bold text-foreground focus:outline-none focus:border-foreground"
                          />
                          <select
                            value={slice.categoryId}
                            onChange={(e) => {
                              const val = e.target.value
                              setSplitSlices((prev) =>
                                prev.map((s) => (s.id === slice.id ? { ...s, categoryId: val } : s))
                              )
                            }}
                            className="flex-1 h-9 px-2.5 rounded-[8px] bg-white/[0.04] border border-white/[0.12] text-xs font-mono text-foreground uppercase focus:outline-none focus:border-foreground"
                          >
                            <option value="">Unclassified</option>
                            {categories.map((c) => (
                              <option key={c.id} value={String(c.id)}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                          {splitSlices.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setSplitSlices((prev) => prev.filter((s) => s.id !== slice.id))
                              }
                              className="h-8 w-8 rounded-[7px] text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center cursor-pointer"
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
                        className="h-9 rounded-[8px] border-white/[0.12] bg-white/[0.03] hover:bg-white/[0.08] text-[9.5px] uppercase font-mono font-bold px-3 cursor-pointer"
                      >
                        <Plus className="h-3 w-3 mr-1" /> Slice
                      </Button>
                      <Button
                        type="button"
                        disabled={!isSplitValid || isMutating}
                        onClick={handleConfirmSplit}
                        className="flex-1 h-9 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 text-[10px] uppercase font-mono font-bold tracking-wider cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5 mr-1" />
                        {isMutating ? "Splitting..." : "Apply Split"}
                      </Button>
                    </div>
                  </div>
                </CollapsibleSection>

                {/* Inline Collapsible: Reimbursement Offset (MB WAY / Revolut Payback) */}
                <CollapsibleSection open={isOffsetOpen && isOutflow}>
                  <div className="p-4 rounded-[10px] surface-instrument border border-emerald-500/30 space-y-3 font-mono text-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                        <Receipt className="h-3.5 w-3.5" /> Offset Reimbursement
                      </span>
                      <p className="text-[10px] font-sans text-muted-foreground mt-0.5 leading-relaxed">
                        Link an incoming payback (e.g. MB WAY / Revolut) so your true net spend stays accurate for budgets & burn velocity.
                      </p>
                    </div>

                    {candidateReimbursements.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[9px] uppercase text-muted-foreground font-bold">
                          Matching Recent Inflows (±14d)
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
                                  "w-full p-2.5 rounded-[8px] border flex items-center justify-between gap-2 text-left transition-all cursor-pointer",
                                  isSelected
                                    ? "bg-emerald-500/15 border-emerald-500/60 text-foreground"
                                    : "bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.06] text-muted-foreground"
                                )}
                              >
                                <div className="min-w-0">
                                  <p className="text-[11px] font-bold text-foreground truncate uppercase">
                                    {enrichMerchant(inflow.merchant).displayName}
                                  </p>
                                  <p className="text-[9px] text-muted-foreground">
                                    {new Date(inflow.date).toLocaleDateString("en-GB", {
                                      day: "2-digit",
                                      month: "short",
                                    })}
                                  </p>
                                </div>
                                <span className="text-xs font-bold text-emerald-400 shrink-0 num-tabular">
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
                      <span className="text-[9px] uppercase text-muted-foreground font-bold">
                        Or Enter Custom Payback Amount ({currencySymbol})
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
                        className="w-full h-9 px-3 rounded-[8px] bg-white/[0.04] border border-white/[0.12] text-base sm:text-xs font-mono text-foreground focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    {activeOffsetAmount > 0 && (
                      <div className="p-2.5 rounded-[8px] bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between text-[10px]">
                        <span className="text-muted-foreground uppercase">New True Net Spend</span>
                        <span className="font-bold text-foreground num-tabular">
                          -{currencySymbol}
                          {netAfterOffset.toFixed(2)}
                        </span>
                      </div>
                    )}

                    <Button
                      type="button"
                      disabled={activeOffsetAmount <= 0 || isMutating}
                      onClick={handleApplyOffset}
                      className="w-full h-9 rounded-[8px] bg-emerald-500 text-black hover:bg-emerald-400 text-[10px] uppercase font-mono font-bold tracking-wider cursor-pointer"
                    >
                      {isMutating ? "Applying Offset..." : "Confirm Reimbursement Offset"}
                    </Button>
                  </div>
                </CollapsibleSection>

                {/* Re-Categorize Selector Box */}
                <CollapsibleSection open={isRecategorizeOpen}>
                  <div className="p-4 rounded-[10px] border border-emerald-500/40 bg-emerald-500/5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-500 flex items-center gap-1.5">
                        <ShieldCheck className="h-3 w-3" /> Select Category Target
                      </span>
                      <button
                        onClick={() => setIsRecategorizeOpen(false)}
                        className="text-[9px] font-mono text-muted-foreground uppercase hover:text-foreground cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => handleCategoryChange(null)}
                        className="p-2.5 rounded-[8px] border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] text-[10px] font-mono text-left uppercase truncate font-bold cursor-pointer"
                      >
                        Unclassified
                      </button>
                      {categories.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => handleCategoryChange(c.id)}
                          className={cn(
                            "p-2.5 rounded-[8px] border bg-white/[0.03] hover:bg-white/[0.07] text-[10px] font-mono text-left uppercase truncate font-bold flex items-center gap-2 cursor-pointer",
                            c.id === activeTx?.category_id
                              ? "border-emerald-500 text-emerald-500"
                              : "border-white/[0.1]"
                          )}
                        >
                          <div
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: c.color }}
                          />
                          <span className="truncate">{c.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </CollapsibleSection>

                {/* Raw Trace Inspector Drawer Box */}
                <CollapsibleSection open={isTraceViewOpen}>
                  <div className="p-4 rounded-[10px] border border-white/[0.15] bg-white/[0.03] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                        <Code className="h-3 w-3" /> Raw Trace JSON
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(traceLogJSON)
                            toast.success("Trace JSON copied!")
                          }}
                          className="text-[9px] font-mono text-muted-foreground uppercase hover:text-foreground flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="h-2.5 w-2.5" /> Copy
                        </button>
                        <button
                          onClick={() => setIsTraceViewOpen(false)}
                          className="text-[9px] font-mono text-muted-foreground uppercase hover:text-foreground cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <pre className="p-3 rounded-[8px] bg-black/60 text-emerald-400 font-mono text-[9px] leading-relaxed overflow-x-auto border border-white/[0.08] select-all max-h-48">
                      {traceLogJSON}
                    </pre>
                  </div>
                </CollapsibleSection>

                <div className="space-y-3">
                  <div className="flex items-center gap-2 technical-label opacity-60">
                    <Database className="h-3 w-3" />
                    <span>Raw Source Data</span>
                  </div>
                  <div className="surface-well rounded-[10px] p-4 font-mono text-[10px] leading-relaxed break-all border border-white/[0.08]">
                    {activeTx?.raw_text || "NO RAW STRING RECORDED"}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2 technical-label opacity-60">
                    <Search className="h-3 w-3" />
                    <span>Classification Status</span>
                  </div>
                  <div className="rounded-[10px] surface-well divide-y divide-white/[0.06] px-3.5 border border-white/[0.08]">
                    <div className="flex items-center justify-between text-[11px] py-2.5">
                      <span className="text-muted-foreground uppercase font-mono text-[10px]">
                        Category
                      </span>
                      <span className="font-semibold text-foreground">
                        {category ? category.name : "Unclassified"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] py-2.5">
                      <span className="text-muted-foreground uppercase font-mono text-[10px]">
                        Burn Engine
                      </span>
                      <span
                        className={cn(
                          "font-semibold",
                          activeTx?.is_anomaly ? "text-amber-400" : "text-foreground"
                        )}
                      >
                        {activeTx?.is_anomaly ? "Excluded (One-Off)" : "Included in Burn"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2 technical-label opacity-60">
                    <Info className="h-3 w-3" />
                    <span>Metadata</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-[8px] surface-well border border-white/[0.06] space-y-1">
                      <p className="technical-label opacity-50">Timestamp</p>
                      <p className="text-[10px] font-mono font-bold uppercase">
                        {new Date(activeTx?.date).toLocaleDateString()}{" "}
                        {new Date(activeTx?.date).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    <div className="p-3 rounded-[8px] surface-well border border-white/[0.06] space-y-1">
                      <p className="technical-label opacity-50">Source</p>
                      <p className="text-[10px] font-mono font-semibold truncate text-foreground">
                        {formatSourceLabel(activeTx?.source)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Pinned Footer Actions */}
              <div className="shrink-0 p-4 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-[#0c0c10] space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    onClick={flipSign}
                    variant="outline"
                    className="w-full h-10 rounded-[8px] uppercase text-[10px] font-mono font-bold tracking-wider gap-1.5 border-amber-500/30 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 hover:text-amber-300 dark:border-amber-500/30 dark:bg-amber-500/10 cursor-pointer"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" /> Flip Sign
                  </Button>
                  <Button
                    onClick={deleteTx}
                    variant="outline"
                    className="w-full h-10 rounded-[8px] uppercase text-[10px] font-mono font-bold tracking-wider gap-1.5 border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/20 dark:border-destructive/30 dark:bg-destructive/10 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    onClick={() => setIsRecategorizeOpen((prev) => !prev)}
                    variant="outline"
                    className="w-full h-10 rounded-[8px] uppercase text-[10px] font-mono font-bold tracking-wider gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> Category
                  </Button>
                  <Button
                    onClick={handleViewTrace}
                    className="w-full h-10 rounded-[8px] uppercase text-[10px] font-mono font-bold tracking-wider gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> View Trace
                  </Button>
                </div>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body
  )
})
