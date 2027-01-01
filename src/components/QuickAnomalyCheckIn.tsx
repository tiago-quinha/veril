"use client"

import React, { useMemo, useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { AlertCircle, Check, X } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { PrivacyValue } from "@/components/ui/privacy-value"
import { t as tr } from "@/lib/i18n"

interface QuickAnomalyCheckInProps {
  expenses: any[]
  categories: any[]
  currencySymbol: string
  isCurrentCycle: boolean
  onTransactionUpdated: (updatedTx: any) => void
}

const STORAGE_KEY = "veril_checked_anomalies_v1"

const IGNORED_KEYWORDS = [
  "rent", "renda", "mortgage", "hipoteca", "salary", "salario", "payroll",
  "transfer", "transferencia", "savings", "poupanca", "xtb", "degiro", "binance", "kraken"
]

function isExcludedRoutine(merchant: string, categoryName?: string): boolean {
  const text = `${merchant || ""} ${categoryName || ""}`.toLowerCase()
  return IGNORED_KEYWORDS.some((kw) => text.includes(kw))
}

function formatRelativeDay(dateStr: string): string {
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return ""
  const now = new Date()
  const diffDays = Math.floor(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) /
      (1000 * 60 * 60 * 24)
  )
  if (diffDays <= 0) return tr("Today")
  if (diffDays === 1) return tr("Yesterday")
  return `${diffDays}d ago`
}

/**
 * WHOOP-inspired 1-tap proactive check-in.
 * Surfaces at most ONE recent unusually large discretionary transaction (last 5 days)
 * so the user can mark it as a one-off anomaly or keep it normal in 1 tap — zero typing.
 */
export function QuickAnomalyCheckIn({
  expenses,
  categories,
  currencySymbol,
  isCurrentCycle,
  onTransactionUpdated,
}: QuickAnomalyCheckInProps) {
  const [dismissedIds, setDismissedIds] = useState<string[]>([])
  const [isUpdating, setIsUpdating] = useState(false)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) setDismissedIds(parsed.map(String))
      }
    } catch {}
    setHydrated(true)
  }, [])

  const persistDismiss = (id: string) => {
    setDismissedIds((prev) => {
      const next = Array.from(new Set([...prev, id])).slice(-100)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }

  const candidate = useMemo(() => {
    if (!hydrated || !isCurrentCycle || !expenses || expenses.length < 3) return null

    const categoryMap = new Map<string, string>()
    categories.forEach((c) => categoryMap.set(String(c.id), c.name || ""))

    const now = Date.now()
    const fiveDaysMs = 5 * 24 * 60 * 60 * 1000

    // Compute category averages across all non-anomaly outflows
    const catTotals = new Map<string, { sum: number; count: number }>()
    let globalSum = 0
    let globalCount = 0

    for (const exp of expenses) {
      const amt = parseFloat(exp.amount)
      if (isNaN(amt) || amt >= 0 || exp.is_anomaly) continue
      const absAmt = Math.abs(amt)
      const catKey = exp.category_id ? String(exp.category_id) : "uncat"
      const cur = catTotals.get(catKey) || { sum: 0, count: 0 }
      catTotals.set(catKey, { sum: cur.sum + absAmt, count: cur.count + 1 })
      globalSum += absAmt
      globalCount += 1
    }

    const globalAvg = globalCount > 0 ? globalSum / globalCount : 25

    // Find recent (<= 5 days) non-anomaly discretionary spikes
    const spikes = expenses
      .filter((exp) => {
        const idStr = String(exp.id)
        if (dismissedIds.includes(idStr)) return false
        if (exp.is_anomaly) return false
        const amt = parseFloat(exp.amount)
        if (isNaN(amt) || amt >= 0) return false
        const absAmt = Math.abs(amt)
        if (absAmt < 35) return false

        const txTime = new Date(exp.date).getTime()
        if (isNaN(txTime) || now - txTime > fiveDaysMs || txTime > now + 86400000) return false

        const catName = exp.category_id ? categoryMap.get(String(exp.category_id)) : ""
        if (isExcludedRoutine(exp.merchant, catName)) return false

        const catKey = exp.category_id ? String(exp.category_id) : "uncat"
        const catStat = catTotals.get(catKey)
        const baseline =
          catStat && catStat.count >= 2
            ? (catStat.sum - absAmt) / Math.max(1, catStat.count - 1)
            : globalAvg

        return absAmt >= Math.max(35, baseline * 1.75)
      })
      .sort((a, b) => Math.abs(parseFloat(b.amount)) - Math.abs(parseFloat(a.amount)))

    return spikes[0] || null
  }, [hydrated, isCurrentCycle, expenses, categories, dismissedIds])

  const handleMarkAnomaly = async () => {
    if (!candidate || isUpdating) return
    const idStr = String(candidate.id)
    setIsUpdating(true)

    // Optimistic UI update
    persistDismiss(idStr)
    onTransactionUpdated({ ...candidate, is_anomaly: true })
    toast.success(tr("Marked as one-off"), {
      description: tr("Excluded {currencySymbol}{v1} from daily forecast.", { currencySymbol: currencySymbol, v1: Math.abs(parseFloat(candidate.amount)).toFixed(2) }),
    })

    try {
      const { error } = await supabase
        .from("tracker_expense")
        .update({ is_anomaly: true })
        .eq("id", candidate.id)
      if (error) throw error
    } catch {
      onTransactionUpdated({ ...candidate, is_anomaly: false })
      toast.error(tr("Could not update transaction"))
    } finally {
      setIsUpdating(false)
    }
  }

  const handleKeepNormal = () => {
    if (!candidate) return
    persistDismiss(String(candidate.id))
  }

  return (
    <AnimatePresence>
      {candidate && (
        <motion.div
          key={candidate.id}
          initial={{ opacity: 0, y: -6, height: 0 }}
          animate={{ opacity: 1, y: 0, height: "auto" }}
          exit={{ opacity: 0, y: -6, height: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="overflow-hidden"
        >
          <div className="p-3 sm:p-3.5 rounded-[10px] surface-instrument border border-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="h-7 w-7 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center shrink-0 mt-0.5">
                <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-sans font-semibold text-foreground leading-snug truncate">
                  <PrivacyValue>
                    <span className="font-mono font-bold num-tabular">
                      {currencySymbol}{Math.abs(parseFloat(candidate.amount)).toFixed(2)}
                    </span>
                  </PrivacyValue>{" "}
                  at <span className="uppercase">{candidate.merchant}</span>
                  <span className="text-muted-foreground font-normal">
                    {" "}· {formatRelativeDay(candidate.date)}
                  </span>
                </p>
                <p className="text-[11px] text-muted-foreground font-sans leading-snug">{tr("Unusual spend — exclude as a one-off so Safe Today stays accurate?")}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 pl-9 sm:pl-0">
              <button
                type="button"
                disabled={isUpdating}
                onClick={handleMarkAnomaly}
                className={cn(
                  "h-8 px-3 rounded-lg bg-foreground text-background hover:bg-foreground/90 text-[11px] font-sans font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                )}
              >
                <Check className="h-3 w-3 stroke-[2.5]" />
                <span>{tr("Exclude")}</span>
              </button>
              <button
                type="button"
                disabled={isUpdating}
                onClick={handleKeepNormal}
                className="h-8 px-2.5 rounded-lg bg-foreground/[0.04] dark:bg-white/[0.05] hover:bg-foreground/[0.08] border border-border text-[11px] font-sans font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
              >
                <X className="h-3 w-3" />
                <span>{tr("Keep Normal")}</span>
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
