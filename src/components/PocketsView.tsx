"use client"

import { useState, useEffect, useMemo } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence, useDragControls } from "framer-motion"
import { supabase } from "@/lib/supabase"
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DecimalField, Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import { Plus, Edit2, X, PiggyBank, Trash2, Calendar, Flag } from "lucide-react"
import { cn } from "@/lib/utils"
import { Tilt } from "@/components/unlumen-ui/tilt"
import { PrivacyValue } from "@/components/ui/privacy-value"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { BLENDER_EASE } from "@/components/ui/collapsible-section"
import { triggerHapticImpact, triggerHapticNotification } from "@/lib/haptics"
import { useSystem } from "@/lib/SystemContext"
import { t as tr, dec, getLocale } from "@/lib/i18n"

export interface CashPocket {
  id: string
  name: string
  targetAmount: number
  savedAmount: number
  monthlyContribution: number
  targetDate?: string
  color: string
}

export function PocketsView() {
  const { user, profile, refreshProfile, currencySymbol } = useSystem()
  const [mounted, setMounted] = useState(false)
  const pocketDragControls = useDragControls()

  useEffect(() => {
    setMounted(true)
  }, [])

  const [pockets, setPockets] = useState<CashPocket[]>(() => {
    const raw = (profile?.ai_journal as any)?.pockets
    return Array.isArray(raw) ? raw : []
  })

  useEffect(() => {
    const rawPockets = (profile?.ai_journal as any)?.pockets
    if (Array.isArray(rawPockets)) setPockets(rawPockets)
  }, [profile?.ai_journal])

  const [isPocketDrawerOpen, setIsPocketDrawerOpen] = useState(false)
  const [editingPocketId, setEditingPocketId] = useState<string | null>(null)
  const [pocketName, setPocketName] = useState("")
  const [pocketTarget, setPocketTarget] = useState("")
  const [pocketSaved, setPocketSaved] = useState("")
  const [pocketMonthly, setPocketMonthly] = useState("")
  const [pocketDate, setPocketDate] = useState("")
  const [pocketColor, setPocketColor] = useState("#10B981")
  const [customAdjustPocketId, setCustomAdjustPocketId] = useState<string | null>(null)
  const [customAdjustAmt, setCustomAdjustAmt] = useState("")

  useEffect(() => {
    if (!isPocketDrawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsPocketDrawerOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isPocketDrawerOpen])

  const persistPockets = async (nextPockets: CashPocket[]) => {
    const targetUserId = user?.id || (await supabase.auth.getUser()).data.user?.id
    if (!targetUserId) return false
    const existing =
      profile?.ai_journal && typeof profile.ai_journal === "object" ? profile.ai_journal : {}
    const updated = { ...existing, pockets: nextPockets }
    const { error } = await supabase
      .from("profiles")
      .update({ ai_journal: updated })
      .eq("id", targetUserId)
    if (error) {
      console.error("Failed to update pockets:", error)
      return false
    }
    refreshProfile?.()
    return true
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
          ? {
              ...p,
              name: cleanName,
              targetAmount: target,
              savedAmount: saved,
              monthlyContribution: monthly,
              targetDate: pocketDate || undefined,
              color: pocketColor,
            }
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

    const ok = await persistPockets(nextPockets)
    if (!ok) {
      setPockets(prevPockets)
      toast.error(tr("Failed to save pocket"))
    }
  }

  const handleAdjustPocketBalance = async (pocketId: string, delta: number) => {
    if (!delta || isNaN(delta)) return
    const prevPockets = [...pockets]
    const nextPockets = pockets.map((p) =>
      p.id === pocketId
        ? { ...p, savedAmount: Math.max(0, parseFloat((p.savedAmount + delta).toFixed(2))) }
        : p
    )
    setPockets(nextPockets)
    if (delta > 0) triggerHapticNotification()
    else triggerHapticImpact()
    toast.success(
      delta > 0
        ? tr("Deposited {currencySymbol}{v1}", { currencySymbol: currencySymbol, v1: dec(delta, 0) })
        : tr("Withdrew {currencySymbol}{v1}", { currencySymbol: currencySymbol, v1: dec(Math.abs(delta), 0) })
    )
    const ok = await persistPockets(nextPockets)
    if (!ok) {
      setPockets(prevPockets)
      toast.error(tr("Failed to update pocket balance"))
    }
  }

  const handleDeletePocket = async (pocketId: string, name: string) => {
    if (!confirm(tr("Delete \"{name}\"? What you saved there is no longer tracked.", { name }))) return
    const prevPockets = [...pockets]
    const nextPockets = pockets.filter((p) => p.id !== pocketId)
    setPockets(nextPockets)
    triggerHapticImpact()
    toast.success(tr("Deleted pocket \"{name}\"", { name: name }))
    const ok = await persistPockets(nextPockets)
    if (!ok) {
      setPockets(prevPockets)
      toast.error(tr("Failed to delete pocket"))
    }
  }

  const pocketsSummary = useMemo(() => {
    const totalSaved = pockets.reduce((s, p) => s + (Number(p.savedAmount) || 0), 0)
    const totalTarget = pockets.reduce((s, p) => s + (Number(p.targetAmount) || 0), 0)
    const totalMonthly = pockets.reduce((s, p) => s + (Number(p.monthlyContribution) || 0), 0)
    return { totalSaved, totalTarget, totalMonthly }
  }, [pockets])

  return (
    <motion.div
      initial={{ opacity: 0, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto max-w-[1500px] p-3.5 md:p-6 space-y-4 md:space-y-6 w-full pb-36 md:pb-8"
    >
      {/* Header */}
      <header className="flex items-end justify-between gap-3 border-b border-foreground/10 pb-3.5 md:pb-5">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5 text-[9px] md:text-[10px] font-mono tracking-[0.2em] uppercase text-muted-foreground">
            <PiggyBank className="h-3.5 w-3.5" />
            <span>{tr("Savings Goals · ")}{pockets.length === 1 ? tr("1 active") : tr("{n} active", { n: pockets.length })}</span>
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tighter uppercase leading-none break-words">{tr("Pockets")}</h1>
        </div>

        <Button
          type="button"
          onClick={openCreatePocketDrawer}
          className="hidden md:inline-flex h-9 px-3.5 rounded-[9px] bg-foreground text-background hover:bg-foreground/90 font-mono text-[10px] font-bold uppercase tracking-wider items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{tr("New Pocket")}</span>
        </Button>
      </header>

      {/* Pockets Summary Telemetry Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="p-3.5 sm:p-5 rounded-[12px] bg-card/40 border border-border dark:border-white/[0.08] flex flex-col justify-between gap-2">
          <span className="text-[8.5px] sm:text-[9px] font-mono uppercase tracking-[0.14em] text-muted-foreground block">{tr("Saved")}</span>
          <div className="text-lg sm:text-2xl font-bold text-foreground tabular-nums truncate">
            <PrivacyValue>
              <CurrencyFigure amount={pocketsSummary.totalSaved} symbol={currencySymbol} size="md" animate />
            </PrivacyValue>
          </div>
        </div>
        <div className="p-3.5 sm:p-5 rounded-[12px] bg-card/40 border border-border dark:border-white/[0.08] flex flex-col justify-between gap-2">
          <span className="text-[8.5px] sm:text-[9px] font-mono uppercase tracking-[0.14em] text-muted-foreground block">{tr("Targets")}</span>
          <div className="text-lg sm:text-2xl font-bold text-foreground tabular-nums truncate">
            <PrivacyValue>
              <CurrencyFigure amount={pocketsSummary.totalTarget} symbol={currencySymbol} size="md" animate />
            </PrivacyValue>
          </div>
        </div>
        <div className="p-3.5 sm:p-5 rounded-[12px] bg-card/40 border border-border dark:border-white/[0.08] flex flex-col justify-between gap-2">
          <span className="text-[8.5px] sm:text-[9px] font-mono uppercase tracking-[0.14em] text-muted-foreground block">{tr("Per Cycle")}</span>
          <div className="text-lg sm:text-2xl font-bold text-emerald-400 tabular-nums truncate">
            <PrivacyValue>
              <CurrencyFigure amount={pocketsSummary.totalMonthly} symbol={currencySymbol} size="md" animate />
            </PrivacyValue>
          </div>
        </div>
      </div>

      {/* Pockets Grid */}
      <div className="grid gap-4 md:gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 pb-6">
        <button
          type="button"
          onClick={openCreatePocketDrawer}
          className={cn(
            "border border-dashed border-border hover:border-foreground/40 hover:bg-secondary/10 transition-all p-4 md:p-10 flex-row md:flex-col items-center justify-center gap-3 md:gap-0 text-left md:text-center cursor-pointer min-h-[68px] md:min-h-[210px] rounded-[12px] group",
            pockets.length > 0 ? "hidden md:flex" : "flex"
          )}
        >
          <Plus className="h-5 w-5 md:h-8 md:w-8 text-muted-foreground group-hover:text-foreground group-hover:scale-110 transition-all md:mb-3 shrink-0" />
          <div>
            <span className="text-xs font-bold uppercase tracking-widest font-mono block">{tr("Create Cash Pocket")}</span>
            <span className="text-[9px] text-muted-foreground uppercase mt-0.5 block">{tr("Save toward travel, taxes, or irregular goals")}</span>
          </div>
        </button>

        {pockets.map((pocket) => {
          const pct =
            pocket.targetAmount > 0 ? Math.min(100, (pocket.savedAmount / pocket.targetAmount) * 100) : 0
          const remaining = Math.max(0, pocket.targetAmount - pocket.savedAmount)
          const cyclesLeft =
            pocket.monthlyContribution > 0 && remaining > 0
              ? Math.ceil(remaining / pocket.monthlyContribution)
              : null
          const isFunded = remaining <= 0 && pocket.targetAmount > 0
          const isAdjusting = customAdjustPocketId === pocket.id
          const paychecks = pocket.monthlyContribution > 0 ? Math.ceil(pocket.targetAmount / pocket.monthlyContribution) : 0
          const blocks = paychecks > 1 && paychecks <= 24 ? paychecks : 1

          return (
            <Tilt
              key={pocket.id}
              rotationFactor={5}
              className="relative overflow-hidden flex flex-col group transition-shadow hover:shadow-lg md:min-h-[210px]"
            >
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
                      title={tr("Edit pocket")}
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePocket(pocket.id, pocket.name)}
                      className="p-1.5 rounded-[6px] text-muted-foreground hover:text-destructive hover:bg-destructive/15 transition-colors cursor-pointer"
                      title={tr("Delete pocket")}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-4 sm:p-5 pt-0 flex-1 flex flex-col justify-between gap-3.5 z-10">
                <div className="space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2 font-mono">
                    <span className="text-xl sm:text-2xl font-bold text-foreground tabular-nums">
                      <PrivacyValue>
                        {currencySymbol}
                        {dec(pocket.savedAmount, 0)}
                      </PrivacyValue>
                    </span>
                    <span className={cn("text-[11px] tabular-nums", isFunded ? "text-emerald-400 font-bold" : "text-muted-foreground")}>
                      {isFunded ? (
                        tr("Goal Funded")
                      ) : (
                        <PrivacyValue>{tr("{amount} to go", { amount: `${currencySymbol}${dec(remaining, 0)}` })}</PrivacyValue>
                      )}
                    </span>
                  </div>

                  {/* One block per paycheck when there is a fixed amount: the empty ones are the paychecks still to come */}
                  <div className="flex items-center gap-2">
                    <div className="flex flex-1 gap-[3px] h-3" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                      {Array.from({ length: blocks }, (_, i) => (
                        <div key={i} className="relative flex-1 surface-well rounded-[3px] overflow-hidden">
                          <div
                            className="absolute inset-y-0 left-0 transition-all duration-500"
                            style={{
                              width: `${Math.min(1, Math.max(0, (pct / 100) * blocks - i)) * 100}%`,
                              backgroundColor: isFunded ? "#10b981" : pocket.color || "#10b981",
                            }}
                          />
                        </div>
                      ))}
                    </div>
                    <span className="flex items-center gap-1 text-[11px] font-mono font-bold text-foreground/80 tabular-nums shrink-0">
                      <Flag className="h-3 w-3" />
                      <PrivacyValue>
                        {currencySymbol}
                        {dec(pocket.targetAmount, 0)}
                      </PrivacyValue>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-muted-foreground">
                    <span>
                      {dec(pct, 0)}%
                      {cyclesLeft ? ` · ${cyclesLeft === 1 ? tr("1 paycheck to go") : tr("{n} paychecks to go", { n: cyclesLeft })}` : ""}
                    </span>
                    {pocket.monthlyContribution > 0 && (
                      <span>{tr("+{amount} per paycheck", { amount: `${currencySymbol}${dec(pocket.monthlyContribution, 0)}` })}</span>
                    )}
                  </div>

                  {pocket.targetDate && (
                    <div className="flex items-center gap-1 text-[10px] font-mono text-muted-foreground">
                      <Calendar className="h-2.5 w-2.5" />
                      {new Date(pocket.targetDate).toLocaleDateString(getLocale(), { day: "2-digit", month: "short", year: "numeric" })}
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
                    <DecimalField
                      type="number"
                      step="any"
                      placeholder={tr("+50 or -25")}
                      value={customAdjustAmt}
                      onChange={(e) => setCustomAdjustAmt(e.target.value)}
                      autoFocus
                      className="flex-1 h-8 px-2.5 rounded-[7px] bg-foreground/[0.04] dark:bg-white/[0.04] border border-border dark:border-white/[0.12] text-xs font-mono text-foreground focus:outline-none focus:border-foreground/50"
                    />
                    <button
                      type="submit"
                      className="h-8 px-2.5 rounded-[7px] bg-foreground text-background text-[10px] font-mono font-bold uppercase cursor-pointer"
                    >{tr("Apply")}</button>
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
                    >{tr("± Custom")}</button>
                  </div>
                )}
              </CardContent>
            </Tilt>
          )
        })}
      </div>

      {/* Mobile Bottom-Right Floating Add Button (matches Ledger / Radar / Portfolio) */}
      <button
        type="button"
        onClick={() => {
          triggerHapticImpact()
          openCreatePocketDrawer()
        }}
        aria-label={tr("New cash pocket")}
        className="md:hidden fixed bottom-[calc(5rem+max(0.5rem,env(safe-area-inset-bottom,0px)))] right-4 z-[99985] h-12 w-12 rounded-xl bg-white text-black font-extrabold shadow-2xl flex items-center justify-center hover:bg-gray-100 border border-white/20 cursor-pointer select-none transition-all active:scale-95"
      >
        <Plus className="h-5 w-5 stroke-[2.5]" />
      </button>

      {/* Native Draggable Bottom Drawer for Create/Edit Cash Pocket */}
      {mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {isPocketDrawerOpen && (
              <motion.div
                key="pocket-drawer-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={() => setIsPocketDrawerOpen(false)}
                className="fixed inset-0 z-[100020] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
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
                        {editingPocketId ? tr("Edit Cash Pocket") : tr("New Cash Pocket")}
                      </h3>
                      <p className="text-[10px] text-muted-foreground font-sans mt-0.5">{tr("Set aside funds for irregular or upcoming goals.")}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsPocketDrawerOpen(false)}
                      className="h-9 w-9 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] hover:bg-white/[0.1] border border-border dark:border-white/[0.08] flex items-center justify-center cursor-pointer"
                    >
                      <X className="h-4 w-4 text-muted-foreground hover:text-foreground" />
                    </button>
                  </div>

                  <form
                    onSubmit={handleSavePocket}
                    className="p-5 space-y-4 overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]"
                  >
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="pocketName"
                        className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground"
                      >{tr("Pocket Name")}</Label>
                      <Input
                        id="pocketName"
                        placeholder={tr("e.g. Emergency Fund, Car Tax, Summer Trip")}
                        value={pocketName}
                        onChange={(e) => setPocketName(e.target.value)}
                        required
                        className="h-10 rounded-[8px] bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.1] text-base sm:text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="pocketTarget"
                          className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground"
                        >{tr("Target (")}{currencySymbol})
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
                        <Label
                          htmlFor="pocketSaved"
                          className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground"
                        >{tr("Saved So Far (")}{currencySymbol})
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
                        <Label
                          htmlFor="pocketMonthly"
                          className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground"
                        >{tr("Per Cycle (")}{currencySymbol})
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
                        <Label
                          htmlFor="pocketDate"
                          className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground"
                        >{tr("Target Date (Opt)")}</Label>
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
                      <Label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">{tr("Accent Color")}</Label>
                      <div className="flex gap-2.5">
                        {["#10B981", "#3B82F6", "#F59E0B", "#A855F7", "#F43F5E", "#94A3B8"].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setPocketColor(c)}
                            className={cn(
                              "h-6 w-6 rounded-full border transition-transform cursor-pointer",
                              pocketColor === c
                                ? "scale-125 border-white ring-2 ring-white/30"
                                : "border-transparent opacity-75"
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
                      {editingPocketId ? tr("Save Changes") : tr("Create Cash Pocket")}
                    </Button>
                  </form>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </motion.div>
  )
}
