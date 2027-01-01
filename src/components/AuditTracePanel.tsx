"use client"

import { DecimalField } from "@/components/ui/input"
import React, { useState, useEffect, useMemo } from "react"
import { createPortal } from "react-dom"
import { useSystem } from "@/lib/SystemContext"
import { EditTransactionSheet } from "@/components/EditSheets"
import { motion, AnimatePresence, useDragControls } from "framer-motion"
import {
  X,
  Trash2,
  Scissors,
  HandCoins,
  Plus,
  Check,
  ChevronDown,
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
import { sameMerchantAs } from "@/lib/same-merchant"
import { t as tr, getLocale, dec } from "@/lib/i18n"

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
    profile,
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
  const [confirmDelete, setConfirmDelete] = useState(false)
  const dragControls = useDragControls()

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
    const isSame = sameMerchantAs(activeTx.merchant, profile?.paycheck_keyword)
    const matches = expenses.filter((e) => isSame(e.merchant))
    const count = matches.length
    const totalAbs = matches.reduce((sum, e) => sum + Math.abs(parseFloat(e.amount) || 0), 0)
    const avg = count > 0 ? totalAbs / count : 0
    return { count, totalAbs, avg, displayName: enrichMerchant(activeTx.merchant).displayName }
  }, [activeTx, expenses, profile?.paycheck_keyword])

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
    setConfirmDelete(false)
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
    if (!confirmDelete) return setConfirmDelete(true)
    setIsMutating(true)
    const { error } = await supabase.from("tracker_expense").delete().eq("id", activeTx.id)
    setIsMutating(false)
    if (error) {
      toast.error(tr("Failed to delete transaction"))
      return
    }
    toast.success(tr("Transaction deleted"))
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
      toast.error(tr("Failed to update anomaly status"))
      return
    }

    toast.success(
      nextVal
        ? tr("Marked as one-off. It no longer counts in your daily spending.")
        : tr("It counts in your daily spending again.")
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
      toast.error(tr("Failed to update category"))
      return
    }

    toast.success(tr("Category updated"))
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

      toast.success(tr("Split into {length} entries", { length: splitSlices.length }))
      setIsSplitOpen(false)
      refreshData()
    } catch (err: any) {
      toast.error(tr(err.message) || tr("Failed to split transaction"))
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
      toast.error(tr("Select a reimbursement or enter a valid offset amount."))
      return
    }
    setIsMutating(true)
    try {
      const baseRaw = activeTx.raw_text || activeTx.merchant
      const tag = selectedInflow
        ? `[OFFSET +${currencySymbol}${dec(activeOffsetAmount, 2)} FROM ${enrichMerchant(selectedInflow.merchant).displayName.toUpperCase()}]`
        : `[OFFSET +${currencySymbol}${dec(activeOffsetAmount, 2)}]`

      if (netAfterOffset <= 0.009) {
        const { error: delExpErr } = await supabase.from("tracker_expense").delete().eq("id", activeTx.id)
        if (delExpErr) throw delExpErr
        if (selectedInflow) {
          await supabase.from("tracker_expense").delete().eq("id", selectedInflow.id)
        }
        toast.success(tr("100% reimbursed — expense & payback netted to €0"))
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

        toast.success(tr("Done. This expense now counts -{currencySymbol}{v1}", { currencySymbol: currencySymbol, v1: dec(netAfterOffset, 2) }))
        setIsOffsetOpen(false)
      }

      refreshData()
    } catch (err: any) {
      toast.error(tr(err.message) || tr("Failed to apply reimbursement offset"))
    } finally {
      setIsMutating(false)
    }
  }

  if (!activeTx && isAuditPanelOpen) return null

  const category = categories.find((c) => c.id === activeTx?.category_id)
  const formattedDate = activeTx?.date
    ? new Date(activeTx.date).toLocaleDateString(getLocale(), {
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

  const card = "rounded-xl surface-instrument"
  const input = "h-11 rounded-[7px] surface-well border border-border text-base sm:text-sm text-foreground outline-none focus:border-foreground/50"
  const primary = "h-11 rounded-[7px] bg-foreground text-background hover:bg-foreground/90 text-sm font-bold cursor-pointer"
  const choice = (selected: boolean) =>
    cn(
      "rounded-[7px] border cursor-pointer transition-colors",
      selected ? "bg-foreground text-background border-foreground" : "border-border text-foreground hover:bg-foreground/[0.06]"
    )

  return createPortal(
    <AnimatePresence>
      {isAuditPanelOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closePanel}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[100004]"
          />

          <motion.aside
            role="dialog"
            aria-label={tr("Transaction details")}
            drag="y"
            dragListener={false}
            dragControls={dragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 100 || info.velocity.y > 500) closePanel()
            }}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-0 left-0 right-0 md:top-0 md:left-auto md:w-[440px] max-h-[92dvh] md:max-h-none bg-popover dark:bg-[#101015] border-t md:border-t-0 md:border-l border-border rounded-t-2xl md:rounded-none z-[100005] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Swipe down to close */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="md:hidden w-full flex justify-center pt-3 pb-2 shrink-0 touch-none cursor-grab active:cursor-grabbing"
            >
              <div className="w-12 h-1 rounded-full bg-muted-foreground/30" />
            </div>

            <div className="shrink-0 flex items-center gap-3 px-5 pt-1 pb-3 md:pt-6">
              <MerchantTile
                merchant={activeTx?.merchant}
                categoryColor={category?.color}
                isIncome={activeAmountNum > 0}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold tracking-tight text-foreground truncate">
                  {enrichMerchant(activeTx?.merchant).displayName}
                </h2>
                <p className="text-xs text-muted-foreground">{formattedDate}</p>
              </div>
              <button
                type="button"
                onClick={closePanel}
                aria-label={tr("Close")}
                className="h-9 w-9 rounded-full border border-border bg-foreground/[0.05] hover:bg-foreground/[0.1] text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-3">
              {/* The numbers first */}
              <div className="flex items-end justify-between gap-3 pb-3">
                <div className="space-y-1.5">
                  <span className="text-xs text-muted-foreground block">{activeAmountNum > 0 ? tr("Money in") : tr("Money out")}</span>
                  <CurrencyFigure
                    amount={activeAmountNum}
                    symbol={currencySymbol}
                    signed={activeAmountNum > 0}
                    size="xl"
                    className="text-foreground"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsRecategorizeOpen((prev) => !prev)
                    setIsSplitOpen(false)
                    setIsOffsetOpen(false)
                  }}
                  aria-expanded={isRecategorizeOpen}
                  title={tr("Tap to change category")}
                  className={cn("h-9 px-3 text-xs font-semibold inline-flex items-center gap-2 min-w-0", choice(isRecategorizeOpen))}
                >
                  {category && <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: category.color }} />}
                  <span className="truncate max-w-[140px]">{category?.name || tr("Uncategorized")}</span>
                  <ChevronDown className={cn("h-3.5 w-3.5 opacity-60 transition-transform shrink-0", isRecategorizeOpen && "rotate-180")} />
                </button>
              </div>

              <CollapsibleSection open={isRecategorizeOpen}>
                <div className={cn(card, "mb-2 p-3 grid grid-cols-2 gap-2")}>
                  <button
                    type="button"
                    onClick={() => handleCategoryChange(null)}
                    className={cn("h-10 px-3 text-xs font-medium text-left truncate", choice(!activeTx?.category_id))}
                  >{tr("Uncategorized")}</button>
                  {categories.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleCategoryChange(c.id)}
                      className={cn("h-10 px-3 text-xs font-medium text-left flex items-center gap-2 min-w-0", choice(c.id === activeTx?.category_id))}
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                      <span className="truncate">{c.name}</span>
                    </button>
                  ))}
                </div>
              </CollapsibleSection>

              {merchantStats && merchantStats.count > 0 && (
                <div className={cn(card, "px-3 py-2.5")}>
                  {merchantStats.count === 1 ? (
                    <p className="text-xs text-muted-foreground">{tr("This is the only entry with this name.")}</p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] text-muted-foreground block truncate">{tr("Times seen")}</span>
                        <div className="h-5 flex items-center text-sm font-semibold num-tabular text-foreground">{merchantStats.count}</div>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] text-muted-foreground block truncate">{tr("In total")}</span>
                        <div className="h-5 flex items-center text-sm font-semibold num-tabular text-foreground"><CurrencyFigure amount={merchantStats.totalAbs} symbol={currencySymbol} size="sm" /></div>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] text-muted-foreground block truncate">{tr("On average")}</span>
                        <div className="h-5 flex items-center text-sm font-semibold num-tabular text-foreground"><CurrencyFigure amount={merchantStats.avg} symbol={currencySymbol} size="sm" /></div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {isOutflow && (
                <>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAnomaly}
                    onClick={handleToggleAnomaly}
                    className={cn(card, "mt-2 w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer")}
                  >
                    <span className="min-w-0">
                      <span className="text-sm font-semibold text-foreground block">{tr("One-off")}</span>
                      <span className="text-xs text-muted-foreground block leading-snug">
                        {isAnomaly ? tr("Not counted in your daily spending") : tr("Leave this out of your daily spending")}
                      </span>
                    </span>
                    <span className={cn("relative h-6 w-10 rounded-full shrink-0 transition-colors", isAnomaly ? "bg-foreground" : "bg-foreground/15")}>
                      <span className={cn("absolute top-1 left-1 h-4 w-4 rounded-full bg-background transition-transform", isAnomaly && "translate-x-4")} />
                    </span>
                  </button>

                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-expanded={isSplitOpen}
                      onClick={() => {
                        setIsSplitOpen((prev) => !prev)
                        setIsOffsetOpen(false)
                        setIsRecategorizeOpen(false)
                      }}
                      className={cn("h-10 px-3 text-sm font-semibold flex items-center justify-center gap-2", choice(isSplitOpen))}
                    >
                      <Scissors className="h-4 w-4" />
                      <span>{tr("Split")}</span>
                    </button>
                    <button
                      type="button"
                      aria-expanded={isOffsetOpen}
                      onClick={() => {
                        setIsOffsetOpen((prev) => !prev)
                        setIsSplitOpen(false)
                        setIsRecategorizeOpen(false)
                      }}
                      className={cn("h-10 px-3 text-sm font-semibold flex items-center justify-center gap-2", choice(isOffsetOpen))}
                    >
                      <HandCoins className="h-4 w-4" />
                      <span>{tr("Paid back")}{candidateReimbursements.length > 0 ? ` (${candidateReimbursements.length})` : ""}</span>
                    </button>
                  </div>
                </>
              )}

              <CollapsibleSection open={isSplitOpen && isOutflow}>
                <div className={cn(card, "mt-2 p-4 space-y-3")}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">{tr("Split into parts")}</span>
                    <span className={cn("text-xs font-semibold num-tabular", Math.abs(splitRemaining) <= 0.01 ? "text-muted-foreground" : "text-amber-500")}>
                      {Math.abs(splitRemaining) <= 0.01
                        ? tr("Adds up")
                        : tr("Left: {currencySymbol}{v1}", { currencySymbol: currencySymbol, v1: dec(splitRemaining, 2) })}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {splitSlices.map((slice) => (
                      <div key={slice.id} className="flex items-center gap-2">
                        <DecimalField
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={slice.amount}
                          onChange={(e) => {
                            const val = e.target.value
                            setSplitSlices((prev) => prev.map((s) => (s.id === slice.id ? { ...s, amount: val } : s)))
                          }}
                          className={cn(input, "w-24 px-3 num-tabular")}
                        />
                        <Select
                          value={slice.categoryId || "__uncategorized__"}
                          onValueChange={(val) => {
                            const nextVal = !val || val === "__uncategorized__" ? "" : String(val)
                            setSplitSlices((prev) => prev.map((s) => (s.id === slice.id ? { ...s, categoryId: nextVal } : s)))
                          }}
                        >
                          <SelectTrigger className="flex-1 min-w-0 !h-11 px-3 rounded-[7px]">
                            <SelectValue>
                              {slice.categoryId
                                ? categories.find((c) => String(c.id) === slice.categoryId)?.name || tr("Uncategorized")
                                : tr("Uncategorized")}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__uncategorized__">{tr("Uncategorized")}</SelectItem>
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
                            aria-label={tr("Remove part")}
                            onClick={() => setSplitSlices((prev) => prev.filter((s) => s.id !== slice.id))}
                            className="h-9 w-9 rounded-[7px] text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        setSplitSlices((prev) => [
                          ...prev,
                          { id: `slice-${Date.now()}`, amount: Math.max(0, splitRemaining).toFixed(2), categoryId: "" },
                        ])
                      }
                      className="h-11 rounded-[7px] text-sm font-semibold px-3 cursor-pointer"
                    >
                      <Plus className="h-4 w-4 mr-1" />{tr(" Add part")}</Button>
                    <Button type="button" disabled={!isSplitValid || isMutating} onClick={handleConfirmSplit} className={cn(primary, "flex-1")}>
                      <Check className="h-4 w-4 mr-1" />
                      {isMutating ? tr("Splitting...") : tr("Apply Split")}
                    </Button>
                  </div>
                </div>
              </CollapsibleSection>

              <CollapsibleSection open={isOffsetOpen && isOutflow}>
                <div className={cn(card, "mt-2 p-4 space-y-3")}>
                  <p className="text-xs text-muted-foreground leading-relaxed">{tr("Someone sent you their share (MB WAY, Revolut)? Take it off this expense.")}</p>

                  {candidateReimbursements.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-xs text-muted-foreground block">{tr("Money you received within 14 days")}</span>
                      <div className="space-y-1.5 max-h-44 overflow-y-auto">
                        {candidateReimbursements.map((inflow) => {
                          const isSelected = String(selectedInflowId) === String(inflow.id)
                          return (
                            <button
                              key={inflow.id}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => {
                                setSelectedInflowId(isSelected ? null : String(inflow.id))
                                setManualOffsetAmount("")
                              }}
                              className={cn("w-full p-2.5 flex items-center justify-between gap-2 text-left", choice(isSelected))}
                            >
                              <span className="min-w-0">
                                <span className="text-xs font-semibold block truncate">{enrichMerchant(inflow.merchant).displayName}</span>
                                <span className="text-xs opacity-60 block">
                                  {new Date(inflow.date).toLocaleDateString(getLocale(), { day: "numeric", month: "short" })}
                                </span>
                              </span>
                              <span className="text-sm font-semibold shrink-0 num-tabular">
                                +{currencySymbol}
                                {dec(Math.abs(parseFloat(inflow.amount)), 2)}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <label className="block space-y-1">
                    <span className="text-xs text-muted-foreground">{tr("Or type the amount (")}{currencySymbol})</span>
                    <DecimalField
                      type="number"
                      step="0.01"
                      min="0"
                      max={absAmount}
                      value={manualOffsetAmount}
                      onChange={(e) => {
                        setSelectedInflowId(null)
                        setManualOffsetAmount(e.target.value)
                      }}
                      className={cn(input, "w-full px-3")}
                    />
                  </label>

                  {activeOffsetAmount > 0 && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-muted-foreground">{tr("This expense will count as")}</span>
                      <span className="text-sm font-bold text-foreground num-tabular">
                        -{currencySymbol}
                        {dec(netAfterOffset, 2)}
                      </span>
                    </div>
                  )}

                  <Button type="button" disabled={activeOffsetAmount <= 0 || isMutating} onClick={handleApplyOffset} className={cn(primary, "w-full")}>
                    {isMutating ? tr("Applying...") : tr("Confirm")}
                  </Button>
                </div>
              </CollapsibleSection>
            </div>

            <div className="shrink-0 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-border grid grid-cols-2 gap-2">
              <Button type="button" onClick={() => setIsEditing(true)} className={primary}>{tr("Edit")}</Button>
              <Button
                type="button"
                disabled={isMutating}
                onClick={deleteTx}
                variant="outline"
                className="w-full h-11 rounded-[7px] text-sm font-semibold gap-2 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive dark:border-destructive/30 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                {confirmDelete ? tr("Tap again") : tr("Delete")}
              </Button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body
  )
})
