"use client"

import { PrivacyValue } from "@/components/ui/privacy-value"
import React, { useState, useEffect, useMemo } from "react"
import { NATIVE_BANK_SYNC } from "@/lib/native-app"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  X,
  Check,
  Store,
  ArrowRight,
  Layers,
  Flame,
  Radio,
  SkipForward,
  Tag,
} from "lucide-react"
import { toast } from "sonner"
import { useSearchParams, useRouter, usePathname } from "next/navigation"
import { useSystem } from "@/lib/SystemContext"
import { enrichMerchant } from "@/lib/merchant-enrichment"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { BLENDER_EASE } from "@/components/ui/collapsible-section"
import { triggerHapticImpact } from "@/lib/haptics"
import { ImpactStyle } from "@capacitor/haptics"
import { cn } from "@/lib/utils"
import { t as tr, getLocale, dec } from "@/lib/i18n"

interface UnnamedTransactionResolverProps {
  expenses: any[]
  categories: any[]
  onTransactionUpdated?: (updatedTx: any) => void
}

const GENERIC_MERCHANT_NAMES = new Set([
  "UNKNOWN MERCHANT",
  "COMPRA CARTAO",
  "COMPRA",
  "MOVIMENTO",
  "PAGAMENTO",
  "PAGAMENTO SERVICOS",
  "TRANSFERENCIA",
  "DEBITO DIRECTO",
  "OPERACAO MB",
  "COMPRA CC",
  "DEVICE INGESTION",
  "TRANSACTION",
  "EXPENSE",
  "SANTANDER",
  "SANTANDER TOTTA",
  "SANTANDER OUTFLOW",
  "SANTANDER BANK",
  "MILLENNIUM",
  "MILLENNIUM BCP",
  "CAIXA GERAL",
  "CGD",
  "ACTIVOBANK",
  "ACTIVO BANK",
  "NOVOBANCO",
  "NOVO BANCO",
  "BANKINTER",
  "MONTEPIO",
  "BANCO CTT",
  "BPI",
  "MOEY",
  "REVOLUT",
  "N26",
  "WISE",
  "CHASE",
  "BARCLAYS",
  "HSBC",
])

export function isUnnamedTransaction(tx: any): boolean {
  if (!tx || parseFloat(tx.amount) >= 0) return false
  const m = (tx.merchant || "").trim().toUpperCase()
  if (!m) return true
  if (GENERIC_MERCHANT_NAMES.has(m)) return true
  if (
    m.startsWith("COMPRA CARTAO") ||
    m.startsWith("COMPRA CC") ||
    m.startsWith("MOVIMENTO CONTA") ||
    m.startsWith("TRANSACTION VIA") ||
    m.startsWith("SANTANDER ") ||
    m.startsWith("MILLENNIUM ") ||
    m.startsWith("CGD ")
  ) {
    return true
  }
  return false
}

export function needsTriageReview(tx: any): boolean {
  if (!tx || parseFloat(tx.amount) >= 0) return false
  return isUnnamedTransaction(tx)
}

export const UnnamedTransactionResolver = React.memo(function UnnamedTransactionResolver({
  expenses,
  categories,
  onTransactionUpdated,
}: UnnamedTransactionResolverProps) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const { currencySymbol, profile, user, refreshProfile } = useSystem()

  const [mounted, setMounted] = useState(false)
  const [locallyResolvedIds, setLocallyResolvedIds] = useState<Set<string | number>>(new Set())
  const [skippedIds, setSkippedIds] = useState<Set<string | number>>(new Set())

  useEffect(() => {
    setMounted(true)
  }, [])

  // Listen to global transaction updates to immediately mark transactions resolved
  useEffect(() => {
    const handleTxUpdated = (e: any) => {
      const tx = e.detail
      if (tx?.id) {
        setLocallyResolvedIds((prev) => new Set([...prev, tx.id, String(tx.id)]))
      }
    }
    window.addEventListener("verilTransactionUpdated", handleTxUpdated)
    return () => window.removeEventListener("verilTransactionUpdated", handleTxUpdated)
  }, [])

  // 1. Identify all transactions needing 15s triage (unnamed merchants prioritized first, then uncategorized outflows)
  const reviewQueue = useMemo(() => {
    const list = expenses.filter((tx) => {
      if (locallyResolvedIds.has(tx.id) || locallyResolvedIds.has(String(tx.id))) return false
      if (skippedIds.has(tx.id) || skippedIds.has(String(tx.id))) return false
      if (typeof window !== "undefined") {
        if (window.sessionStorage.getItem(`veril_resolved_tx_${tx.id}`)) return false
        if (window.localStorage.getItem(`veril_resolved_tx_${tx.id}`)) return false
      }
      return needsTriageReview(tx)
    })
    return list.sort((a, b) => {
      const aUnnamed = isUnnamedTransaction(a) ? 0 : 1
      const bUnnamed = isUnnamedTransaction(b) ? 0 : 1
      if (aUnnamed !== bUnnamed) return aUnnamed - bUnnamed
      return new Date(b.date).getTime() - new Date(a.date).getTime()
    })
  }, [expenses, locallyResolvedIds, skippedIds])

  const unnamedCount = useMemo(
    () => reviewQueue.filter((tx) => isUnnamedTransaction(tx)).length,
    [reviewQueue]
  )

  const [activeTx, setActiveTx] = useState<any | null>(null)
  const [merchantInput, setMerchantInput] = useState("")
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null)
  const [createRule, setCreateRule] = useState(true)
  const [applyRetroactively, setApplyRetroactively] = useState(true)
  const [markAnomaly, setMarkAnomaly] = useState(false)
  const [pinToRadar, setPinToRadar] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  // 2. Frequent known merchants for 1-tap suggestion chips
  const frequentMerchants = useMemo(() => {
    const counts = new Map<string, { name: string; count: number; categoryId: number | null }>()
    expenses.forEach((tx) => {
      if (!isUnnamedTransaction(tx)) {
        const nameUpper = (tx.merchant || "").trim().toUpperCase()
        if (
          nameUpper &&
          nameUpper.length > 2 &&
          !GENERIC_MERCHANT_NAMES.has(nameUpper) &&
          !nameUpper.startsWith("COMPRA CARTAO")
        ) {
          const current = counts.get(nameUpper) || {
            name: nameUpper,
            count: 0,
            categoryId: tx.category_id,
          }
          counts.set(nameUpper, {
            name: nameUpper,
            count: current.count + 1,
            categoryId: tx.category_id || current.categoryId,
          })
        }
      }
    })

    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((meta) => ({ name: meta.name.toUpperCase(), categoryId: meta.categoryId }))
  }, [expenses])

  // Smart Rules 2.0: Count how many OTHER transactions share this merchant keyword (for retroactive batch apply)
  const retroactiveMatches = useMemo(() => {
    if (!activeTx) return []
    const kw = merchantInput.trim().toLowerCase()
    if (kw.length < 3) return []
    return expenses.filter((tx) => {
      if (String(tx.id) === String(activeTx.id)) return false
      if (parseFloat(tx.amount) >= 0) return false
      const m = (tx.merchant || "").toLowerCase()
      const raw = (tx.raw_text || "").toLowerCase()
      const matchesName = m.includes(kw) || raw.includes(kw)
      if (!matchesName) return false
      return !tx.category_id || (selectedCategoryId && tx.category_id !== selectedCategoryId)
    })
  }, [activeTx, merchantInput, expenses, selectedCategoryId])

  const loadTxIntoDeck = (tx: any) => {
    setActiveTx(tx)
    const unnamed = isUnnamedTransaction(tx)
    setMerchantInput(unnamed ? "" : enrichMerchant(tx.merchant).displayName.toUpperCase())
    setSelectedCategoryId(tx.category_id || null)
    setMarkAnomaly(Boolean(tx.is_anomaly))
    setPinToRadar(false)
  }

  // 3. Auto-open resolver from query param or native push event
  useEffect(() => {
    let isMounted = true

    const triggerResolveById = async (id: string) => {
      if (!id) return
      if (typeof window !== "undefined") {
        if (
          window.sessionStorage.getItem(`veril_resolved_tx_${id}`) ||
          window.localStorage.getItem(`veril_resolved_tx_${id}`)
        ) {
          return
        }
      }

      const match = expenses.find((e) => String(e.id) === String(id))
      if (match) {
        if (needsTriageReview(match)) loadTxIntoDeck(match)
        return
      }

      const numId = parseInt(id, 10)
      const isPureNumber = !isNaN(numId) && String(numId) === id.trim()
      let query = supabase.from("tracker_expense").select("*")
      if (isPureNumber) {
        query = query.eq("id", numId)
      } else {
        query = query.ilike("raw_text", `%${id}%`)
      }

      const { data } = await query.maybeSingle()
      if (isMounted && data && needsTriageReview(data)) {
        loadTxIntoDeck(data)
      }
    }

    const resolveTxId = searchParams.get("resolveTxId")
    if (resolveTxId) triggerResolveById(resolveTxId)

    const handleNativeEvent = (e: any) => {
      const detail = e.detail
      const path = detail?.targetPath || ""
      const id = path.startsWith("/resolve/") ? path.replace("/resolve/", "") : detail?.txId || ""
      if (id) triggerResolveById(id)
    }
    window.addEventListener("verilResolveTx", handleNativeEvent)

    if (typeof window !== "undefined" && (window as any).Capacitor?.isNativePlatform?.()) {
      try {
        const { Plugins } = (window as any).Capacitor
        if (Plugins?.[NATIVE_BANK_SYNC]?.getPendingResolveTx) {
          Plugins[NATIVE_BANK_SYNC].getPendingResolveTx()
            .then((res: any) => {
              if (res?.txId) {
                Plugins[NATIVE_BANK_SYNC].clearPendingResolveTx().catch(() => {})
                triggerResolveById(res.txId)
              }
            })
            .catch(() => {})
        }
      } catch {}
    }

    return () => {
      isMounted = false
      window.removeEventListener("verilResolveTx", handleNativeEvent)
    }
  }, [searchParams, expenses])

  const closeResolver = () => {
    setActiveTx(null)
    setMerchantInput("")
    if (searchParams.get("resolveTxId")) {
      const params = new URLSearchParams(searchParams.toString())
      params.delete("resolveTxId")
      router.replace(`${pathname}?${params.toString()}`, { scroll: false })
    }
  }

  const advanceToNextInQueue = (excludeId: string | number) => {
    const nextItem = reviewQueue.find((tx) => String(tx.id) !== String(excludeId))
    if (nextItem) {
      loadTxIntoDeck(nextItem)
    } else {
      closeResolver()
    }
  }

  const handleSkipCurrent = () => {
    if (!activeTx) return
    triggerHapticImpact(ImpactStyle.Light)
    const id = activeTx.id
    setSkippedIds((prev) => new Set([...prev, id, String(id)]))
    advanceToNextInQueue(id)
  }

  // 4. Smart auto-category matching when typing/tapping merchant
  const handleSelectMerchantName = (name: string, defaultCatId?: number | null) => {
    const nameUpper = name.toUpperCase()
    setMerchantInput(nameUpper)
    if (defaultCatId) {
      setSelectedCategoryId(defaultCatId)
      return
    }

    const found = frequentMerchants.find((m) => m.name.toUpperCase() === nameUpper)
    if (found?.categoryId) {
      setSelectedCategoryId(found.categoryId)
      return
    }

    const lower = nameUpper.toLowerCase()
    const matchedCategory = categories.find((c) => {
      const cName = c.name.toLowerCase()
      if (
        lower.includes("continente") ||
        lower.includes("pingo doce") ||
        lower.includes("auchan") ||
        lower.includes("lidl") ||
        lower.includes("supermercado")
      ) {
        return cName.includes("aliment") || cName.includes("food") || cName.includes("grocer") || cName.includes("supermerc")
      }
      if (
        lower.includes("uber") ||
        lower.includes("bolt") ||
        lower.includes("galp") ||
        lower.includes("repsol") ||
        lower.includes("bp") ||
        lower.includes("combust")
      ) {
        return cName.includes("transp") || cName.includes("car") || cName.includes("fuel") || cName.includes("gas")
      }
      if (
        lower.includes("restaurante") ||
        lower.includes("cafe") ||
        lower.includes("mcdonald") ||
        lower.includes("burger")
      ) {
        return cName.includes("restaur") || cName.includes("dining") || cName.includes("food")
      }
      return false
    })

    if (matchedCategory) {
      setSelectedCategoryId(matchedCategory.id)
    }
  }

  // 5. Submit & Persist (including Smart Rules 2.0 retroactive batch update & Radar pin)
  const handleSave = async () => {
    if (!activeTx || !merchantInput.trim()) {
      toast.error(tr("Please enter a merchant name"))
      return
    }

    setIsSaving(true)
    triggerHapticImpact(ImpactStyle.Medium)
    const cleanMerchant = merchantInput.trim()
    const cleanCategoryId = selectedCategoryId || activeTx.category_id || null

    try {
      // A. Update current transaction
      const { error: txError } = await supabase
        .from("tracker_expense")
        .update({
          merchant: cleanMerchant,
          category_id: cleanCategoryId,
          is_anomaly: markAnomaly,
        })
        .eq("id", activeTx.id)

      if (txError) throw txError

      // B. Smart Rules 2.0: Save rule + apply retroactively to matching past entries
      let retroCount = 0
      const targetUserId = user?.id || (await supabase.auth.getUser()).data.user?.id

      if (createRule && cleanCategoryId && cleanMerchant.length >= 3 && targetUserId) {
        await supabase.from("merchant_rules").upsert(
          {
            user_id: targetUserId,
            keyword: cleanMerchant.toLowerCase(),
            category_id: cleanCategoryId,
          },
          { onConflict: "user_id,keyword" }
        )

        if (applyRetroactively && retroactiveMatches.length > 0) {
          const idsToUpdate = retroactiveMatches.map((m) => m.id)
          const { error: batchErr } = await supabase
            .from("tracker_expense")
            .update({ category_id: cleanCategoryId })
            .in("id", idsToUpdate)
          if (!batchErr) {
            retroCount = idsToUpdate.length
            idsToUpdate.forEach((id) => {
              const matched = retroactiveMatches.find((m) => m.id === id)
              if (matched && onTransactionUpdated) {
                onTransactionUpdated({ ...matched, category_id: cleanCategoryId })
              }
            })
          }
        }
      }

      // C. Optional Pin to Radar
      if (pinToRadar && targetUserId) {
        const currentJournal = profile?.ai_journal || {}
        const pinned: any[] = Array.isArray(currentJournal.radar_pinned)
          ? currentJournal.radar_pinned
          : []
        const exists = pinned.some(
          (p: any) => (p.merchant || "").toUpperCase() === cleanMerchant.toUpperCase()
        )
        if (!exists) {
          const nextPinned = [
            ...pinned,
            {
              merchant: cleanMerchant.toUpperCase(),
              amount: Math.abs(parseFloat(activeTx.amount) || 0),
              cadence: "monthly",
              pinnedAt: new Date().toISOString(),
            },
          ]
          await supabase
            .from("profiles")
            .update({ ai_journal: { ...currentJournal, radar_pinned: nextPinned } })
            .eq("id", targetUserId)
          refreshProfile()
        }
      }

      const updatedTx = {
        ...activeTx,
        merchant: cleanMerchant,
        category_id: cleanCategoryId,
        is_anomaly: markAnomaly,
      }

      setLocallyResolvedIds((prev) => new Set([...prev, activeTx.id, String(activeTx.id)]))
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(`veril_resolved_tx_${activeTx.id}`, "true")
        window.dispatchEvent(new CustomEvent("verilTransactionUpdated", { detail: updatedTx }))
      }
      if (onTransactionUpdated) onTransactionUpdated(updatedTx)

      const retroSuffix = retroCount > 0 ? ` + ${retroCount} past updated` : ""
      const radarSuffix = pinToRadar ? " · Pinned to Radar" : ""
      toast.success(tr("Reviewed: {cleanMerchant}{retroSuffix}{radarSuffix}", { cleanMerchant: cleanMerchant, retroSuffix: retroSuffix, radarSuffix: radarSuffix }))

      advanceToNextInQueue(activeTx.id)
      router.refresh()
    } catch (err: any) {
      console.error("[Triage Deck] Save failed:", err)
      toast.error(tr("Failed to update transaction."))
    } finally {
      setIsSaving(false)
    }
  }

  const activeQueueIndex = activeTx
    ? Math.max(0, reviewQueue.findIndex((tx) => String(tx.id) === String(activeTx.id)))
    : 0
  const totalInDeck = Math.max(1, reviewQueue.length)

  return (
    <>
      {/* Compact 15s Triage Banner (shows when unnamed or uncategorized outflows exist) */}
      {reviewQueue.length > 0 && !activeTx && (
        <div className="w-full">
          <button
            type="button"
            onClick={() => {
              triggerHapticImpact(ImpactStyle.Light)
              loadTxIntoDeck(reviewQueue[0])
            }}
            className="w-full flex items-center justify-between p-3 sm:p-3.5 surface-instrument hover:bg-foreground/[0.05] dark:hover:bg-white/[0.05] border border-amber-500/35 hover:border-amber-500/65 transition-all cursor-pointer group text-left shadow-xs rounded-[10px] gap-3"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="h-8 w-8 rounded-[8px] bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                <Layers className="h-4 w-4 text-amber-400" />
              </div>
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-foreground">
                    {reviewQueue.length === 1 ? tr("1 pending") : tr("{n} pending", { n: reviewQueue.length })}</span>
                  {unnamedCount > 0 && (
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-[5px] bg-amber-500/15 text-amber-400 border border-amber-500/30 font-bold uppercase shrink-0">
                      {unnamedCount}{tr(" Unnamed")}</span>
                  )}
                </div>
                <p className="text-[11px] font-mono text-muted-foreground truncate">{tr("Next:")}{" "}
                  <span className="font-bold text-foreground">
                    {!isUnnamedTransaction(reviewQueue[0]) && `${enrichMerchant(reviewQueue[0].merchant).displayName} `}
                    <PrivacyValue>-{currencySymbol}{dec(Math.abs(parseFloat(reviewQueue[0].amount)), 2)}</PrivacyValue>
                    {" · "}
                    {new Date(reviewQueue[0].date).toLocaleDateString(getLocale(), { day: "2-digit", month: "short" })}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase font-bold tracking-wider text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1.5 rounded-[7px] group-hover:bg-amber-500 group-hover:text-black transition-colors shrink-0">
              <span>{tr("Review")}</span>
              <ArrowRight className="h-3 w-3 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </button>
        </div>
      )}

      {/* 15s Swipeable Daily Triage Deck Bottom Drawer */}
      {mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {activeTx && (
              <div className="fixed inset-0 z-[999999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={closeResolver}
                  className="absolute inset-0 cursor-pointer"
                />

                <motion.div
                  initial={{ y: "100%" }}
                  animate={{ y: 0 }}
                  exit={{ y: "100%" }}
                  transition={{ type: "spring", damping: 28, stiffness: 300 }}
                  className="relative w-full max-w-lg bg-popover dark:bg-[#101015] border-t sm:border border-border dark:border-white/[0.12] p-5 md:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-2xl shadow-[0_-16px_48px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] z-10 space-y-4 max-h-[92dvh] sm:max-h-[88vh] overflow-y-auto flex flex-col font-mono text-xs"
                >
                  {/* Top Drag Handle */}
                  <div className="w-12 h-1 bg-foreground/20 dark:bg-white/[0.22] rounded-full mx-auto my-0.5 shrink-0" />

                  {/* Deck Header + Progress Counter */}
                  <div className="flex items-center justify-between border-b border-border dark:border-white/[0.08] pb-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <Store className="h-4 w-4 text-foreground" />
                        <h3 className="text-sm font-bold font-mono tracking-wider uppercase text-foreground">{tr("Review Transactions")}</h3>
                        <span className="px-1.5 py-0.5 rounded-[5px] bg-foreground/[0.06] dark:bg-white/[0.06] border border-border dark:border-white/[0.1] text-[9px] text-muted-foreground font-bold">
                          {Math.min(activeQueueIndex + 1, totalInDeck)} / {totalInDeck}
                        </span>
                      </div>
                      <p className="text-[10px] text-muted-foreground font-sans">{tr("Swipe left to skip · Tap category & confirm to auto-learn rules.")}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={closeResolver}
                      className="h-9 w-9 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] hover:bg-white/[0.1] border border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>

                  {/* Thin Progress Rail */}
                  <div className="w-full h-1 rounded-full surface-well overflow-hidden shrink-0">
                    <motion.div
                      className="h-full bg-foreground/80 rounded-full"
                      animate={{
                        width: `${Math.min(100, ((activeQueueIndex + 1) / totalInDeck) * 100)}%`,
                      }}
                      transition={{ duration: 0.45, ease: BLENDER_EASE }}
                    />
                  </div>

                  {/* Swipeable Active Card */}
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={String(activeTx.id)}
                      initial={{ opacity: 0, x: 24, scale: 0.98 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -28, scale: 0.98 }}
                      transition={{ duration: 0.34, ease: BLENDER_EASE }}
                      drag="x"
                      dragConstraints={{ left: 0, right: 0 }}
                      dragElastic={0.22}
                      onDragEnd={(_, info) => {
                        if (info.offset.x < -85 || info.velocity.x < -450) {
                          handleSkipCurrent()
                        } else if (
                          (info.offset.x > 85 || info.velocity.x > 450) &&
                          merchantInput.trim() &&
                          !isSaving
                        ) {
                          handleSave()
                        }
                      }}
                      className="space-y-4"
                    >
                      {/* Transaction Amount Highlight Plaque */}
                      <div className="p-3.5 surface-instrument rounded-[10px] flex items-center justify-between">
                        <div className="space-y-0.5">
                          <span className="block text-[9px] font-mono uppercase text-muted-foreground font-bold">{tr("Amount")}</span>
                          <CurrencyFigure
                            amount={-Math.abs(parseFloat(activeTx.amount) || 0)}
                            symbol={currencySymbol}
                            size="lg"
                            className="text-foreground"
                          />
                        </div>
                        <div className="text-right space-y-0.5 font-mono text-xs">
                          <span className="text-[9px] uppercase text-muted-foreground font-bold">{tr("DATE")}</span>
                          <div className="text-foreground font-semibold">
                            {new Date(activeTx.date)
                              .toLocaleDateString(getLocale(), {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })
                              .replace(/Sept/g, "Sep")}
                          </div>
                        </div>
                      </div>

                      {/* Raw Snippet */}
                      {activeTx.raw_text && (
                        <div className="text-[10px] font-mono text-muted-foreground/80 surface-well p-2.5 rounded-[8px] border border-border dark:border-white/[0.06] truncate">
                          <span className="text-muted-foreground uppercase text-[8.5px] block mb-0.5 font-bold">{tr("Bank Statement Text")}</span>
                          {activeTx.raw_text}
                        </div>
                      )}

                      {/* 1-Tap Frequent Merchants (only when unnamed) */}
                      {isUnnamedTransaction(activeTx) && frequentMerchants.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[9.5px] font-mono uppercase tracking-wider text-muted-foreground font-bold">{tr("Frequent Merchants")}</span>
                          <div className="flex flex-wrap gap-1.5">
                            {frequentMerchants.map((m) => {
                              const isSelected = merchantInput.toUpperCase() === m.name.toUpperCase()
                              return (
                                <button
                                  key={m.name}
                                  type="button"
                                  onClick={() => handleSelectMerchantName(m.name, m.categoryId)}
                                  className={cn(
                                    "px-2.5 py-1.5 rounded-[7px] text-[10.5px] font-mono font-bold uppercase border transition-all cursor-pointer",
                                    isSelected
                                      ? "bg-foreground text-background border-foreground shadow-sm"
                                      : "bg-foreground/[0.04] dark:bg-white/[0.04] hover:bg-foreground/[0.08] dark:hover:bg-white/[0.08] border-border dark:border-white/[0.1] text-foreground"
                                  )}
                                >
                                  {m.name}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {/* Merchant Name Input */}
                      <div className="space-y-1.5">
                        <label className="text-[9.5px] font-mono uppercase tracking-wider text-muted-foreground block font-bold">{tr("Merchant Name")}</label>
                        <Input
                          type="text"
                          inputMode="text"
                          value={merchantInput}
                          onChange={(e) => handleSelectMerchantName(e.target.value)}
                          placeholder={tr("e.g. Grocery Store, Coffee Shop, Fuel...")}
                          className="h-10 rounded-[8px] font-mono text-base sm:text-xs bg-foreground/[0.04] dark:bg-white/[0.04] border-border dark:border-white/[0.12] focus-visible:ring-1 focus-visible:ring-foreground uppercase"
                        />
                      </div>

                      {/* 1-Tap Category Grid */}
                      <div className="space-y-1.5">
                        <label className="text-[9.5px] font-mono uppercase tracking-wider text-muted-foreground block font-bold">{tr("Category")}</label>
                        <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto p-2 border border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] rounded-[10px]">
                          {categories.map((c) => {
                            const isSelected = selectedCategoryId === c.id
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  triggerHapticImpact(ImpactStyle.Light)
                                  setSelectedCategoryId(c.id)
                                }}
                                className={cn(
                                  "p-2.5 text-left text-[11px] font-mono border flex items-center gap-2 transition-all cursor-pointer truncate rounded-[8px]",
                                  isSelected
                                    ? "bg-foreground text-background border-foreground font-bold shadow-sm"
                                    : "bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.07] dark:hover:bg-white/[0.07] border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground"
                                )}
                              >
                                <div
                                  className="h-2.5 w-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: c.color || "#10b981" }}
                                />
                                <span className="truncate uppercase">{c.name}</span>
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      {/* Tactile Quick Flags: One-Off Anomaly + Pin to Radar */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setMarkAnomaly((prev) => !prev)}
                          className={cn(
                            "h-9 px-3 rounded-[8px] border text-[10px] font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                            markAnomaly
                              ? "bg-amber-500/15 border-amber-500/45 text-amber-400"
                              : "bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <Flame className="h-3.5 w-3.5" />
                          <span>{tr("One-Off")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPinToRadar((prev) => !prev)}
                          className={cn(
                            "h-9 px-3 rounded-[8px] border text-[10px] font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                            pinToRadar
                              ? "bg-foreground text-background border-foreground"
                              : "bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <Radio className="h-3.5 w-3.5" />
                          <span>{tr("Pin Radar")}</span>
                        </button>
                      </div>

                      {/* Smart Rules 2.0 Toggle (Future + Retroactive Past Batch) */}
                      <div className="p-3 rounded-[10px] surface-well border border-border dark:border-white/[0.07] space-y-2">
                        <label className="flex items-center gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={createRule}
                            onChange={(e) => setCreateRule(e.target.checked)}
                            className="h-4 w-4 appearance-none shrink-0 rounded-[5px] border border-foreground/25 bg-transparent cursor-pointer grid place-content-center checked:bg-foreground checked:border-foreground checked:after:content-['✓'] checked:after:text-background checked:after:text-[10px] checked:after:font-bold checked:after:leading-none"
                          />
                          <span className="text-[11px] font-mono text-foreground/90">{tr("Always auto-categorize this merchant")}</span>
                        </label>
                        {createRule && retroactiveMatches.length > 0 && (
                          <label className="flex items-center gap-2.5 pl-6 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={applyRetroactively}
                              onChange={(e) => setApplyRetroactively(e.target.checked)}
                              className="h-3.5 w-3.5 appearance-none shrink-0 rounded-[5px] border border-foreground/25 bg-transparent cursor-pointer grid place-content-center checked:bg-foreground checked:border-foreground checked:after:content-['✓'] checked:after:text-background checked:after:text-[10px] checked:after:font-bold checked:after:leading-none"
                            />
                            <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                              <Check className="h-3 w-3 shrink-0" />{tr("Also apply to ")}{retroactiveMatches.length}{tr(" past matching")}{" "}
                              {retroactiveMatches.length === 1 ? tr("transaction") : tr("transactions")}
                            </span>
                          </label>
                        )}
                      </div>
                    </motion.div>
                  </AnimatePresence>

                  {/* Deck Footer Actions */}
                  <div className="flex items-center gap-2 pt-2 border-t border-border dark:border-white/[0.08]">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleSkipCurrent}
                      className="w-1/3 h-10 rounded-[8px] border-border dark:border-white/[0.12] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.08] dark:hover:bg-white/[0.08] font-mono text-[10px] uppercase cursor-pointer font-bold flex items-center justify-center gap-1.5"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      <span>{tr("Skip")}</span>
                    </Button>
                    <Button
                      type="button"
                      disabled={!merchantInput.trim() || isSaving}
                      onClick={handleSave}
                      className="w-2/3 h-10 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 font-mono text-[10px] uppercase font-bold tracking-wider cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Check className="h-4 w-4" />
                      {isSaving
                        ? tr("Saving...")
                        : totalInDeck > 1
                        ? tr("Confirm & Next")
                        : tr("Confirm & Done")}
                    </Button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  )
})
