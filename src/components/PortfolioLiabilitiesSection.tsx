"use client"

import React, { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence, useDragControls } from "framer-motion"
import { CreditCard, Landmark, Home, FileText, Plus, Edit2, Trash2, X, Minus, Scale } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { useSystem } from "@/lib/SystemContext"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { PrivacyValue } from "@/components/ui/privacy-value"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { BLENDER_EASE } from "@/components/ui/collapsible-section"
import { triggerHapticImpact, triggerHapticNotification } from "@/lib/haptics"

export interface LiabilityItem {
  id: string
  name: string
  type: "credit_card" | "loan" | "mortgage" | "other"
  balance: number
  apr?: number
  monthlyPayment?: number
}

const LIABILITY_TYPES: { id: LiabilityItem["type"]; label: string; icon: any }[] = [
  { id: "credit_card", label: "Credit Card", icon: CreditCard },
  { id: "loan", label: "Personal / Auto Loan", icon: Landmark },
  { id: "mortgage", label: "Mortgage", icon: Home },
  { id: "other", label: "Other Debt", icon: FileText },
]

interface PortfolioLiabilitiesSectionProps {
  liquidBalance: number
  investedValuation: number
  currencySymbol: string
}

export const PortfolioLiabilitiesSection = React.memo(function PortfolioLiabilitiesSection({
  liquidBalance,
  investedValuation,
  currencySymbol,
}: PortfolioLiabilitiesSectionProps) {
  const { user, profile, refreshProfile } = useSystem()
  const [mounted, setMounted] = useState(false)
  const dragControls = useDragControls()

  useEffect(() => {
    setMounted(true)
  }, [])

  const [liabilities, setLiabilities] = useState<LiabilityItem[]>(() => {
    const raw = (profile?.ai_journal as any)?.liabilities
    return Array.isArray(raw) ? raw : []
  })

  useEffect(() => {
    const raw = (profile?.ai_journal as any)?.liabilities
    if (Array.isArray(raw)) setLiabilities(raw)
  }, [profile?.ai_journal])

  const [isDrawerOpen, setIsDrawerOpen] = useState(false)

  useEffect(() => {
    if (!isDrawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsDrawerOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isDrawerOpen])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [type, setType] = useState<LiabilityItem["type"]>("credit_card")
  const [balance, setBalance] = useState("")
  const [apr, setApr] = useState("")
  const [monthlyPayment, setMonthlyPayment] = useState("")
  const [paydownId, setPaydownId] = useState<string | null>(null)
  const [paydownAmt, setPaydownAmt] = useState("")

  const totalLiabilities = useMemo(
    () => liabilities.reduce((s, item) => s + Math.max(0, Number(item.balance) || 0), 0),
    [liabilities]
  )
  const totalMonthlyDebt = useMemo(
    () => liabilities.reduce((s, item) => s + Math.max(0, Number(item.monthlyPayment) || 0), 0),
    [liabilities]
  )
  const realNetWorth = liquidBalance + investedValuation - totalLiabilities

  const persistLiabilities = async (nextList: LiabilityItem[]) => {
    const targetUserId = user?.id || (await supabase.auth.getUser()).data.user?.id
    if (!targetUserId) return false
    const existing = (profile?.ai_journal && typeof profile.ai_journal === "object") ? profile.ai_journal : {}
    const { error } = await supabase
      .from("profiles")
      .update({ ai_journal: { ...existing, liabilities: nextList } })
      .eq("id", targetUserId)
    if (error) {
      console.error("Failed to persist liabilities:", error)
      return false
    }
    refreshProfile?.()
    return true
  }

  const openAddDrawer = () => {
    setEditingId(null)
    setName("")
    setType("credit_card")
    setBalance("")
    setApr("")
    setMonthlyPayment("")
    setIsDrawerOpen(true)
  }

  const openEditDrawer = (item: LiabilityItem) => {
    setEditingId(item.id)
    setName(item.name)
    setType(item.type)
    setBalance(String(item.balance))
    setApr(item.apr != null ? String(item.apr) : "")
    setMonthlyPayment(item.monthlyPayment != null ? String(item.monthlyPayment) : "")
    setIsDrawerOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = name.trim()
    const bal = parseFloat(balance)
    if (!cleanName) {
      toast.error("Enter a liability name")
      return
    }
    if (isNaN(bal) || bal < 0) {
      toast.error("Enter a valid balance")
      return
    }

    const parsedApr = apr.trim() !== "" ? parseFloat(apr) : undefined
    const parsedMonthly = monthlyPayment.trim() !== "" ? parseFloat(monthlyPayment) : undefined

    const prev = [...liabilities]
    let next: LiabilityItem[]
    if (editingId) {
      next = liabilities.map((l) =>
        l.id === editingId
          ? { ...l, name: cleanName, type, balance: bal, apr: parsedApr, monthlyPayment: parsedMonthly }
          : l
      )
    } else {
      next = [
        ...liabilities,
        {
          id: `liab-${Date.now()}`,
          name: cleanName,
          type,
          balance: bal,
          apr: parsedApr,
          monthlyPayment: parsedMonthly,
        },
      ]
    }

    setLiabilities(next)
    setIsDrawerOpen(false)
    triggerHapticNotification()
    toast.success(editingId ? `Updated "${cleanName}"` : `Added "${cleanName}"`)

    const ok = await persistLiabilities(next)
    if (!ok) {
      setLiabilities(prev)
      toast.error("Failed to save liability")
    }
  }

  const handlePaydown = async (id: string, amount: number) => {
    if (isNaN(amount) || amount <= 0) return
    const prev = [...liabilities]
    const next = liabilities.map((l) =>
      l.id === id ? { ...l, balance: Math.max(0, parseFloat((l.balance - amount).toFixed(2))) } : l
    )
    setLiabilities(next)
    setPaydownId(null)
    setPaydownAmt("")
    triggerHapticNotification()
    toast.success(`Paid down ${currencySymbol}${amount.toFixed(2)}`)
    const ok = await persistLiabilities(next)
    if (!ok) {
      setLiabilities(prev)
      toast.error("Failed to update balance")
    }
  }

  const handleDelete = async (id: string, itemName: string) => {
    const prev = [...liabilities]
    const next = liabilities.filter((l) => l.id !== id)
    setLiabilities(next)
    triggerHapticImpact()
    toast.success(`Removed "${itemName}"`)
    const ok = await persistLiabilities(next)
    if (!ok) {
      setLiabilities(prev)
      toast.error("Failed to remove liability")
    }
  }

  return (
    <section className="space-y-4 pt-2">
      {/* Section Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-[9px] font-mono font-bold uppercase tracking-[0.18em] text-muted-foreground">
            <Scale className="h-3.5 w-3.5" />
            <span>Balance Sheet · Real Net Worth</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight uppercase text-foreground">
            Liabilities & Net Equity
          </h2>
        </div>

        <button
          type="button"
          onClick={openAddDrawer}
          className="h-8 px-3 rounded-[8px] border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-[10px] font-mono font-bold uppercase tracking-wider text-foreground transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Liability</span>
        </button>
      </div>

      {/* Real Net Worth Equation Card */}
      <div className="p-4 sm:p-5 rounded-[12px] bg-card/40 border border-white/[0.08] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-3 border-b border-white/[0.07]">
          <div className="space-y-1">
            <span className="text-[9px] font-mono uppercase tracking-[0.18em] text-muted-foreground block">
              Real Net Worth
            </span>
            <div
              className={cn(
                "text-2xl sm:text-4xl font-mono font-bold tracking-tighter tabular-nums",
                realNetWorth >= 0 ? "text-foreground" : "text-rose-400"
              )}
            >
              <PrivacyValue>
                <CurrencyFigure amount={realNetWorth} symbol={currencySymbol} size="xl" animate />
              </PrivacyValue>
            </div>
          </div>
          {totalMonthlyDebt > 0 && (
            <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">
              Debt Service: <span className="text-rose-400 font-bold"><PrivacyValue>{currencySymbol}{totalMonthlyDebt.toFixed(0)}/mo</PrivacyValue></span>
            </span>
          )}
        </div>

        {/* 3-Part Breakdown */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 font-mono">
          <div className="p-2.5 sm:p-3 rounded-[8px] bg-white/[0.02] border border-white/[0.06] space-y-1 min-w-0">
            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-muted-foreground block truncate">
              Liquid Cash
            </span>
            <div className="text-xs sm:text-sm font-bold text-foreground tabular-nums truncate">
              <PrivacyValue>{currencySymbol}{liquidBalance.toFixed(0)}</PrivacyValue>
            </div>
          </div>

          <div className="p-2.5 sm:p-3 rounded-[8px] bg-white/[0.02] border border-white/[0.06] space-y-1 min-w-0">
            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-muted-foreground block truncate">
              + Investments
            </span>
            <div className="text-xs sm:text-sm font-bold text-emerald-400 tabular-nums truncate">
              <PrivacyValue>{currencySymbol}{investedValuation.toFixed(0)}</PrivacyValue>
            </div>
          </div>

          <div className="p-2.5 sm:p-3 rounded-[8px] bg-white/[0.02] border border-white/[0.06] space-y-1 min-w-0">
            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-muted-foreground block truncate">
              − Liabilities
            </span>
            <div className={cn("text-xs sm:text-sm font-bold tabular-nums truncate", totalLiabilities > 0 ? "text-rose-400" : "text-muted-foreground")}>
              <PrivacyValue>{currencySymbol}{totalLiabilities.toFixed(0)}</PrivacyValue>
            </div>
          </div>
        </div>

        {/* Liabilities List */}
        {liabilities.length > 0 ? (
          <div className="space-y-2 pt-1">
            {liabilities.map((item) => {
              const typeMeta = LIABILITY_TYPES.find((t) => t.id === item.type) || LIABILITY_TYPES[3]
              const Icon = typeMeta.icon
              const isPayingDown = paydownId === item.id

              return (
                <div
                  key={item.id}
                  className="p-3 sm:p-3.5 rounded-[10px] bg-white/[0.02] border border-white/[0.07] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-8 w-8 rounded-[8px] bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 shrink-0">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-foreground truncate">
                          {item.name}
                        </div>
                        <div className="text-[9.5px] font-mono text-muted-foreground uppercase flex items-center gap-2 flex-wrap">
                          <span>{typeMeta.label}</span>
                          {item.apr != null && item.apr > 0 && <span>· {item.apr}% APR</span>}
                          {item.monthlyPayment != null && item.monthlyPayment > 0 && (
                            <span>· {currencySymbol}{item.monthlyPayment.toFixed(0)}/mo</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right font-mono">
                        <div className="text-sm font-bold text-rose-400 tabular-nums">
                          <PrivacyValue>-{currencySymbol}{item.balance.toFixed(2)}</PrivacyValue>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPaydownId(isPayingDown ? null : item.id)
                          setPaydownAmt("")
                        }}
                        className="h-7 px-2 rounded-[6px] border border-white/[0.1] bg-white/[0.03] hover:bg-emerald-500/15 hover:border-emerald-500/30 hover:text-emerald-400 text-[9px] font-mono font-bold uppercase transition-colors cursor-pointer"
                        title="Record a paydown"
                      >
                        Pay
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditDrawer(item)}
                        className="p-1.5 rounded-[6px] text-muted-foreground hover:text-foreground hover:bg-white/[0.06] cursor-pointer"
                        title="Edit liability"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id, item.name)}
                        className="p-1.5 rounded-[6px] text-muted-foreground hover:text-destructive hover:bg-destructive/15 cursor-pointer"
                        title="Delete liability"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isPayingDown && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        handlePaydown(item.id, parseFloat(paydownAmt))
                      }}
                      className="flex items-center gap-2 pt-2 border-t border-white/[0.06]"
                    >
                      <span className="text-[10px] font-mono uppercase text-muted-foreground shrink-0">
                        Pay down ({currencySymbol}):
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="100.00"
                        value={paydownAmt}
                        onChange={(e) => setPaydownAmt(e.target.value)}
                        autoFocus
                        className="flex-1 h-8 px-2.5 rounded-[7px] bg-white/[0.04] border border-white/[0.12] text-xs font-mono text-foreground focus:outline-none focus:border-foreground/50"
                      />
                      <button
                        type="submit"
                        className="h-8 px-3 rounded-[7px] bg-foreground text-background text-[10px] font-mono font-bold uppercase cursor-pointer"
                      >
                        Apply
                      </button>
                    </form>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="py-4 px-3 rounded-[8px] border border-dashed border-white/[0.08] text-center">
            <p className="text-[11px] font-mono text-muted-foreground">
              No liabilities tracked. Add credit cards, loans, or mortgages to compute true Real Net Worth.
            </p>
          </div>
        )}
      </div>

      {/* Native Draggable Bottom Drawer */}
      {mounted && typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {isDrawerOpen && (
            <motion.div
              key="liability-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setIsDrawerOpen(false)}
              className="fixed inset-0 z-[100020] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
            >
              <motion.div
                key="liability-sheet"
                initial={{ y: "100%", opacity: 0.96 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: "100%", opacity: 0 }}
                transition={{ duration: 0.36, ease: BLENDER_EASE }}
                drag="y"
                dragListener={false}
                dragControls={dragControls}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.55 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 85 || info.velocity.y > 260) {
                    setIsDrawerOpen(false)
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md bg-[#101015] border-t sm:border border-white/[0.12] rounded-t-2xl sm:rounded-2xl shadow-[0_-16px_48px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col overflow-hidden max-h-[88dvh]"
              >
                <div
                  onPointerDown={(e) => dragControls.start(e)}
                  className="w-full flex justify-center pt-2.5 pb-1.5 cursor-grab active:cursor-grabbing select-none shrink-0 touch-none"
                >
                  <div className="w-12 h-1 bg-white/[0.22] rounded-full" />
                </div>

                <div className="px-5 pb-3.5 pt-1 border-b border-white/[0.08] flex items-center justify-between shrink-0">
                  <div>
                    <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
                      {editingId ? "Edit Liability" : "Add Liability"}
                    </h3>
                    <p className="text-[10px] text-muted-foreground font-sans mt-0.5">
                      Deducted automatically from your real net worth.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDrawerOpen(false)}
                    className="h-9 w-9 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center cursor-pointer"
                  >
                    <X className="h-4 w-4 text-muted-foreground hover:text-foreground" />
                  </button>
                </div>

                <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                  <div className="space-y-1.5">
                    <Label htmlFor="liabName" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      Account Name
                    </Label>
                    <Input
                      id="liabName"
                      placeholder="e.g. Visa Card, Car Loan, Home Mortgage"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      className="h-10 rounded-[8px] bg-white/[0.03] border-white/[0.1] text-base sm:text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      Liability Type
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      {LIABILITY_TYPES.map((t) => {
                        const Icon = t.icon
                        const active = type === t.id
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setType(t.id)}
                            className={cn(
                              "h-9 px-3 rounded-[8px] border text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer",
                              active
                                ? "bg-foreground text-background border-foreground"
                                : "bg-white/[0.02] border-white/[0.08] text-muted-foreground hover:text-foreground"
                            )}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{t.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="liabBalance" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      Outstanding Balance ({currencySymbol})
                    </Label>
                    <Input
                      id="liabBalance"
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="1200.00"
                      value={balance}
                      onChange={(e) => setBalance(e.target.value)}
                      required
                      className="h-10 rounded-[8px] bg-white/[0.03] border-white/[0.1] text-base sm:text-xs font-mono"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="liabApr" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                        APR % (Opt)
                      </Label>
                      <Input
                        id="liabApr"
                        type="number"
                        step="0.1"
                        inputMode="decimal"
                        placeholder="16.5"
                        value={apr}
                        onChange={(e) => setApr(e.target.value)}
                        className="h-10 rounded-[8px] bg-white/[0.03] border-white/[0.1] text-base sm:text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="liabMonthly" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                        Monthly Payment ({currencySymbol})
                      </Label>
                      <Input
                        id="liabMonthly"
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="150"
                        value={monthlyPayment}
                        onChange={(e) => setMonthlyPayment(e.target.value)}
                        className="h-10 rounded-[8px] bg-white/[0.03] border-white/[0.1] text-base sm:text-xs font-mono"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="w-full h-11 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 font-mono text-xs font-bold uppercase tracking-wider cursor-pointer"
                  >
                    {editingId ? "Save Changes" : "Add Liability"}
                  </Button>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </section>
  )
})
