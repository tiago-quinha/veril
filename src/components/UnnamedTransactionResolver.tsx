"use client"

import React, { useState, useEffect, useMemo } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { 
  CreditCard, 
  X, 
  Check, 
  Tag, 
  Store, 
  ArrowRight, 
  Sparkles,
  AlertCircle,
  HelpCircle
} from "lucide-react"
import { toast } from "sonner"
import { useSearchParams, useRouter, usePathname } from "next/navigation"
import { useSystem } from "@/lib/SystemContext"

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
  "HSBC"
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
  ) return true
  return false
}

export function UnnamedTransactionResolver({
  expenses,
  categories,
  onTransactionUpdated
}: UnnamedTransactionResolverProps) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const { currencySymbol } = useSystem()

  const [mounted, setMounted] = useState(false)
  const [locallyResolvedIds, setLocallyResolvedIds] = useState<Set<string | number>>(new Set())

  useEffect(() => {
    setMounted(true)
  }, [])

  // Listen to global transaction updates to immediately mark transactions resolved
  useEffect(() => {
    const handleTxUpdated = (e: any) => {
      const tx = e.detail
      if (tx?.id) {
        setLocallyResolvedIds(prev => new Set([...prev, tx.id, String(tx.id)]))
      }
    }
    window.addEventListener("legerTransactionUpdated", handleTxUpdated)
    return () => window.removeEventListener("legerTransactionUpdated", handleTxUpdated)
  }, [])

  // 1. Identify all transactions needing a store name (excluding locally resolved ones immediately)
  const unnamedList = useMemo(() => {
    return expenses.filter(tx => {
      if (locallyResolvedIds.has(tx.id) || locallyResolvedIds.has(String(tx.id))) return false
      if (typeof window !== "undefined") {
        if (window.sessionStorage.getItem(`leger_resolved_tx_${tx.id}`)) return false
        if (window.localStorage.getItem(`leger_resolved_tx_${tx.id}`)) return false
      }
      return isUnnamedTransaction(tx)
    })
  }, [expenses, locallyResolvedIds])

  const [activeTx, setActiveTx] = useState<any | null>(null)
  const [merchantInput, setMerchantInput] = useState("")
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null)
  const [createRule, setCreateRule] = useState(true)
  const [isSaving, setIsSaving] = useState(false)

  // 2. Compute user's most frequent known merchants for 1-tap suggestion chips (Uppercase & Deduplicated)
  const frequentMerchants = useMemo(() => {
    const counts = new Map<string, { name: string; count: number; categoryId: number | null }>()
    expenses.forEach((tx) => {
      if (!isUnnamedTransaction(tx)) {
        const nameUpper = (tx.merchant || "").trim().toUpperCase()
        if (nameUpper && nameUpper.length > 2 && !GENERIC_MERCHANT_NAMES.has(nameUpper) && !nameUpper.startsWith("COMPRA CARTAO")) {
          const current = counts.get(nameUpper) || { name: nameUpper, count: 0, categoryId: tx.category_id }
          counts.set(nameUpper, { name: nameUpper, count: current.count + 1, categoryId: tx.category_id || current.categoryId })
        }
      }
    })

    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .map((meta) => ({ name: meta.name.toUpperCase(), categoryId: meta.categoryId }))
  }, [expenses])

  // 3. Handle query param trigger, native custom events, and Capacitor plugin checks to auto-open resolver drawer
  useEffect(() => {
    let isMounted = true

    const triggerResolveById = async (id: string) => {
      if (!id) return
      if (typeof window !== "undefined") {
        if (window.sessionStorage.getItem(`leger_resolved_tx_${id}`) || window.localStorage.getItem(`leger_resolved_tx_${id}`)) {
          return
        }
      }

      // A. Look up in active expenses array
      const match = expenses.find((e) => String(e.id) === String(id))
      if (match) {
        if (isUnnamedTransaction(match)) {
          openResolver(match)
        }
        return
      }

      // B. Fetch real-time from Supabase
      const numId = parseInt(id, 10)
      const isPureNumber = !isNaN(numId) && String(numId) === id.trim()
      let query = supabase.from("tracker_expense").select("*")
      if (isPureNumber) {
        query = query.eq("id", numId)
      } else {
        query = query.ilike("raw_text", `%${id}%`)
      }

      const { data } = await query.maybeSingle()
      if (isMounted && data) {
        if (isUnnamedTransaction(data) && typeof window !== "undefined" && !window.sessionStorage.getItem(`leger_resolved_tx_${data.id}`) && !window.localStorage.getItem(`leger_resolved_tx_${data.id}`)) {
          openResolver(data)
        }
      }
    }

    // Check URL Search Params
    const resolveTxId = searchParams.get("resolveTxId")
    if (resolveTxId) {
      triggerResolveById(resolveTxId)
    }

    // Listen to Native Custom Event
    const handleNativeEvent = (e: any) => {
      const detail = e.detail
      const path = detail?.targetPath || ""
      const id = path.startsWith("/resolve/") ? path.replace("/resolve/", "") : (detail?.txId || "")
      if (id) {
        triggerResolveById(id)
      }
    }
    window.addEventListener("legerResolveTx", handleNativeEvent)

    // Check Capacitor Native Plugin Pending
    if (typeof window !== "undefined" && (window as any).Capacitor?.isNativePlatform?.()) {
      try {
        const { Plugins } = (window as any).Capacitor
        if (Plugins?.LegerBankSync?.getPendingResolveTx) {
          Plugins.LegerBankSync.getPendingResolveTx().then((res: any) => {
            if (res?.txId) {
              Plugins.LegerBankSync.clearPendingResolveTx().catch(() => {})
              triggerResolveById(res.txId)
            }
          }).catch(() => {})
        }
      } catch (err) {}
    }

    return () => {
      isMounted = false
      window.removeEventListener("legerResolveTx", handleNativeEvent)
    }
  }, [searchParams, expenses, unnamedList])

  const openResolver = (tx: any) => {
    if (!tx || !isUnnamedTransaction(tx)) return
    if (typeof window !== "undefined") {
      if (window.sessionStorage.getItem(`leger_resolved_tx_${tx.id}`) || window.localStorage.getItem(`leger_resolved_tx_${tx.id}`)) {
        return
      }
    }
    setActiveTx(tx)
    setMerchantInput("")
    setSelectedCategoryId(tx.category_id || null)
  }

  const closeResolver = () => {
    setActiveTx(null)
    setMerchantInput("")
    // Remove query param if present
    if (searchParams.get("resolveTxId")) {
      const params = new URLSearchParams(searchParams.toString())
      params.delete("resolveTxId")
      router.replace(`${pathname}?${params.toString()}`, { scroll: false })
    }
  }

  // 4. Smart Auto-Category matching when merchant name is typed or selected
  const handleSelectMerchantName = (name: string, defaultCatId?: number | null) => {
    const nameUpper = name.toUpperCase()
    setMerchantInput(nameUpper)
    if (defaultCatId) {
      setSelectedCategoryId(defaultCatId)
      return
    }

    // Attempt match with frequent merchants
    const found = frequentMerchants.find((m) => m.name.toUpperCase() === nameUpper)
    if (found?.categoryId) {
      setSelectedCategoryId(found.categoryId)
      return
    }

    // Keyword heuristics
    const lower = nameUpper.toLowerCase()
    const matchedCategory = categories.find((c) => {
      const cName = c.name.toLowerCase()
      if (lower.includes("continente") || lower.includes("pingo doce") || lower.includes("auchan") || lower.includes("lidl") || lower.includes("supermercado")) {
        return cName.includes("aliment") || cName.includes("food") || cName.includes("grocer")
      }
      if (lower.includes("uber") || lower.includes("bolt") || lower.includes("galp") || lower.includes("repsol") || lower.includes("bp") || lower.includes("combust")) {
        return cName.includes("transp") || cName.includes("car") || cName.includes("fuel")
      }
      if (lower.includes("restaurante") || lower.includes("cafe") || lower.includes("mcdonald") || lower.includes("burger")) {
        return cName.includes("restaur") || cName.includes("dining") || cName.includes("food")
      }
      return false
    })

    if (matchedCategory) {
      setSelectedCategoryId(matchedCategory.id)
    }
  }

  // 5. Submit & Persist to Supabase
  const handleSave = async () => {
    if (!activeTx || !merchantInput.trim()) {
      toast.error("Please enter a merchant name")
      return
    }

    setIsSaving(true)
    const cleanMerchant = merchantInput.trim()
    const cleanCategoryId = selectedCategoryId || activeTx.category_id || null

    try {
      // Update transaction
      const { error: txError } = await supabase
        .from("tracker_expense")
        .update({
          merchant: cleanMerchant,
          category_id: cleanCategoryId
        })
        .eq("id", activeTx.id)

      if (txError) throw txError

      // Optionally create auto-categorization rule
      if (createRule && cleanCategoryId && cleanMerchant.length >= 3) {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          await supabase
            .from("merchant_rules")
            .upsert({
              user_id: user.id,
              keyword: cleanMerchant.toLowerCase(),
              category_id: cleanCategoryId
            }, { onConflict: "user_id,keyword" })
        }
      }

      const updatedTx = {
        ...activeTx,
        merchant: cleanMerchant,
        category_id: cleanCategoryId
      }

      // Optimistically remove from local unnamed banner list immediately
      setLocallyResolvedIds(prev => new Set([...prev, activeTx.id, String(activeTx.id)]))
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(`leger_resolved_tx_${activeTx.id}`, "true")
      }

      if (onTransactionUpdated) {
        onTransactionUpdated(updatedTx)
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent('legerTransactionUpdated', { detail: updatedTx }))
      }

      toast.success(`Updated transaction: ${cleanMerchant}`)
      closeResolver()
      router.refresh()
    } catch (err: any) {
      console.error("[Unnamed Resolver] Save failed:", err)
      toast.error("Failed to update transaction.")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <>
      {/* Top Banner Indicator (Only renders if there are transactions needing store names) */}
      {unnamedList.length > 0 && !activeTx && (
        <div className="w-full">
          <button
            type="button"
            onClick={() => openResolver(unnamedList[0])}
            className="w-full flex items-center justify-between p-3 sm:p-4 bg-card/40 hover:bg-card/80 border border-amber-500/30 hover:border-amber-500/70 transition-all cursor-pointer group text-left shadow-xs rounded-none gap-3"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="h-8 w-8 rounded-none bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                <Store className="h-4 w-4 text-amber-500" />
              </div>
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-foreground">
                    {unnamedList.length} Unnamed {unnamedList.length === 1 ? "Transaction" : "Transactions"}
                  </span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 bg-amber-500/15 text-amber-500 border border-amber-500/30 font-bold uppercase shrink-0">
                    Needs Merchant
                  </span>
                </div>
                <p className="text-[11px] font-mono text-muted-foreground truncate">
                  Latest: <span className="font-bold text-foreground">-{currencySymbol}{Math.abs(parseFloat(unnamedList[0].amount)).toFixed(2)}</span> · Tap to identify store & auto-categorize
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase font-bold tracking-wider text-amber-500 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 group-hover:bg-amber-500 group-hover:text-black transition-colors shrink-0">
              <span>Resolve</span>
              <ArrowRight className="h-3 w-3 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </button>
        </div>
      )}

      {/* Pure Isolated Notification Resolve Modal (Portaled directly to document.body) */}
      {mounted && typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {activeTx && (
            <div className="fixed inset-0 z-[999999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/90 backdrop-blur-md">
              {/* Backdrop Click Dismiss */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={closeResolver}
                className="absolute inset-0 cursor-pointer"
              />

              {/* Bottom Drawer Card */}
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 28, stiffness: 320 }}
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 100 || info.velocity.y > 200) {
                    closeResolver()
                  }
                }}
                className="relative w-full max-w-lg bg-[#09090b] border-t sm:border border-border/80 p-5 md:p-6 rounded-t-2xl sm:rounded-2xl shadow-[0_-10px_50px_rgba(0,0,0,0.9)] z-10 space-y-4 max-h-[92dvh] sm:max-h-[85vh] overflow-y-auto flex flex-col font-mono text-xs"
              >
                {/* Top Drag Handle Indicator */}
                <div className="w-12 h-1 bg-muted-foreground/30 rounded-full mx-auto my-1 cursor-grab active:cursor-grabbing shrink-0" />

                {/* Header */}
                <div className="flex items-center justify-between border-b border-border/50 pb-3">
                  <div className="flex items-center gap-2">
                    <Store className="h-4 w-4 text-foreground" />
                    <h3 className="text-base font-bold font-mono tracking-tight uppercase text-foreground">
                      Identify Merchant
                    </h3>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={closeResolver}
                    className="h-8 w-8 rounded-none text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                {/* Transaction Amount Highlight */}
                <div className="p-3.5 bg-secondary/20 border border-border flex items-center justify-between rounded-none">
                  <div className="space-y-0.5">
                    <span className="text-[9px] font-mono uppercase text-muted-foreground font-bold">TRANSACTION AMOUNT</span>
                    <div className="text-2xl sm:text-3xl font-mono font-bold tracking-tight text-foreground">
                      -{currencySymbol}{Math.abs(parseFloat(activeTx.amount)).toFixed(2)}
                    </div>
                  </div>
                  <div className="text-right space-y-0.5 font-mono text-xs">
                    <span className="text-[9px] uppercase text-muted-foreground font-bold">CAPTURED DATE</span>
                    <div className="text-foreground font-semibold">
                      {new Date(activeTx.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).replace(/Sept/g, "Sep")}
                    </div>
                  </div>
                </div>

                {/* Raw Statement / Push Snippet */}
                {activeTx.raw_text && (
                  <div className="text-[10px] font-mono text-muted-foreground/80 bg-secondary/10 p-2.5 border border-border/40 truncate">
                    <span className="text-muted-foreground uppercase text-[9px] block mb-0.5 font-bold">Push Notification Text:</span>
                    {activeTx.raw_text}
                  </div>
                )}

                {/* 1-Tap Quick Suggestion Chips */}
                {frequentMerchants.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-bold">
                      Frequent Stores (1-Tap):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {frequentMerchants.map((m) => {
                        const isSelected = merchantInput.toUpperCase() === m.name.toUpperCase()
                        return (
                          <button
                            key={m.name}
                            type="button"
                            onClick={() => handleSelectMerchantName(m.name, m.categoryId)}
                            className={`px-3 py-1.5 text-xs font-mono font-bold uppercase border transition-all cursor-pointer ${
                              isSelected
                                ? "bg-foreground text-background border-foreground shadow-sm"
                                : "bg-secondary/40 hover:bg-secondary border-border text-foreground"
                            }`}
                          >
                            {m.name.toUpperCase()}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Manual Merchant Input Field */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block font-bold">
                    Store / Recipient Name:
                  </label>
                  <div className="relative">
                    <Input
                      type="text"
                      autoFocus
                      inputMode="text"
                      value={merchantInput}
                      onChange={(e) => handleSelectMerchantName(e.target.value)}
                      placeholder="e.g. Continente, Pingo Doce, Uber, Galp..."
                      className="h-10 rounded-none font-mono text-xs bg-secondary/30 border-border focus-visible:ring-1 focus-visible:ring-foreground uppercase"
                    />
                  </div>
                </div>

                {/* Category Selector */}
                <div className="space-y-2">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block font-bold">
                    Expense Category:
                  </label>
                  <div className="grid grid-cols-2 gap-2 sm:gap-2.5 max-h-48 sm:max-h-56 overflow-y-auto p-2 border border-border/50 bg-secondary/15 rounded-none">
                    {categories.map((c) => {
                      const isSelected = selectedCategoryId === c.id
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedCategoryId(c.id)}
                          className={`p-2.5 text-left text-xs font-mono border flex items-center gap-2.5 transition-all cursor-pointer truncate rounded-none ${
                            isSelected
                              ? "bg-foreground text-background border-foreground font-bold shadow-sm"
                              : "bg-secondary/30 hover:bg-secondary/60 border-border/70 text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <div 
                            className="h-2.5 w-2.5 rounded-full shrink-0 shadow-xs" 
                            style={{ backgroundColor: c.color || "#10b981" }} 
                          />
                          <span className="truncate uppercase">{c.name}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Checkbox: Remember for future auto-categorization */}
                <div className="flex items-center gap-2 pt-1 cursor-pointer select-none" onClick={() => setCreateRule(!createRule)}>
                  <input
                    type="checkbox"
                    checked={createRule}
                    onChange={(e) => setCreateRule(e.target.checked)}
                    className="rounded-none border-border bg-secondary/40 text-foreground cursor-pointer h-4 w-4"
                  />
                  <span className="text-[11px] font-mono text-muted-foreground">
                    Always categorize future transactions from this store
                  </span>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-2 pt-2 border-t border-border/40">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={closeResolver}
                    className="w-1/3 h-10 rounded-none border-border font-mono text-xs uppercase cursor-pointer font-bold"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    disabled={!merchantInput.trim() || isSaving}
                    onClick={handleSave}
                    className="w-2/3 h-10 rounded-none bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase font-bold tracking-wider cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Check className="h-4 w-4" />
                    {isSaving ? "Saving..." : "Confirm & Save"}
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
}
