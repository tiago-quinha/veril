"use client"

import React, { useState } from "react"
import { createPortal } from "react-dom"
import { motion } from "framer-motion"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import { useSystem } from "@/lib/SystemContext"
import { parseFlexibleAmount } from "@/lib/csv-bank-parser"
import { snapshotFor } from "@/lib/balance"
import { cn } from "@/lib/utils"
import { t as tr, dec } from "@/lib/i18n"

const field = "w-full h-11 px-3 rounded-[7px] surface-well border border-border text-base text-foreground outline-none focus:border-foreground/50"
const primary = "w-full h-11 rounded-[7px] bg-foreground text-background text-sm font-bold disabled:opacity-50 cursor-pointer"

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  if (typeof document === "undefined") return null
  return createPortal(
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={onClose} className="fixed inset-0 z-[100030] bg-black/70 backdrop-blur-sm flex items-end justify-center">
      <motion.div
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-md bg-popover dark:bg-[#101015] border-t border-border rounded-t-2xl p-5 space-y-4 max-h-[92dvh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <div className="w-12 h-1 bg-muted-foreground/30 rounded-full mx-auto" />
        <h2 className="text-base font-bold tracking-tight">{title}</h2>
        {children}
      </motion.div>
    </motion.div>,
    document.body,
  )
}

const announce = () => window.dispatchEvent(new Event("veril_transaction_updated"))

export interface EditableTransaction {
  id: string | number
  amount: number | string
  merchant: string | null
  date: string
}

export function EditTransactionSheet({ tx, onClose, onSaved }: { tx: EditableTransaction; onClose: () => void; onSaved: () => void }) {
  const original = Number(tx.amount) || 0
  const [name, setName] = useState(tx.merchant || "")
  const [amount, setAmount] = useState(dec(Math.abs(original)).replace(/\s/g, ""))
  const [income, setIncome] = useState(original > 0)
  const [date, setDate] = useState(tx.date.slice(0, 10))
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const { currencySymbol } = useSystem()

  const done = (message: string) => {
    toast.success(message)
    announce()
    onSaved()
    onClose()
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const value = Math.abs(parseFlexibleAmount(amount) ?? 0)
    if (!value) return toast.error(tr("Type an amount above zero."))
    setBusy(true)
    const { error } = await supabase
      .from("tracker_expense")
      .update({ merchant: name.trim(), amount: income ? value : -value, ...(date && date !== tx.date.slice(0, 10) ? { date } : {}) })
      .eq("id", tx.id)
    setBusy(false)
    if (error) return toast.error(tr("Could not save the change."))
    done(tr("Saved."))
  }

  const remove = async () => {
    if (!confirmDelete) return setConfirmDelete(true)
    setBusy(true)
    const { error } = await supabase.from("tracker_expense").delete().eq("id", tx.id)
    setBusy(false)
    if (error) return toast.error(tr("Could not delete it."))
    done(tr("Deleted."))
  }

  return (
    <Sheet title={tr("Edit transaction")} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={tr("Type")}>
          {[false, true].map((isIncome) => (
            <button
              key={String(isIncome)}
              type="button"
              aria-pressed={income === isIncome}
              onClick={() => setIncome(isIncome)}
              className={cn("h-9 rounded-[7px] border text-xs font-bold cursor-pointer", income === isIncome ? "bg-foreground text-background border-foreground" : "border-border text-muted-foreground")}
            >
              {isIncome ? tr("Money in") : tr("Money out")}
            </button>
          ))}
        </div>
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">{tr("Amount (")}{currencySymbol})</span>
          <input className={field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">{tr("Name")}</span>
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">{tr("Date")}</span>
          <input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <button type="submit" disabled={busy} className={primary}>{tr("Save")}</button>
        <button type="button" disabled={busy} onClick={remove} className="w-full h-11 rounded-[7px] border border-destructive/30 text-destructive text-sm font-semibold cursor-pointer">
          {confirmDelete ? tr("Tap again to delete") : tr("Delete transaction")}
        </button>
      </form>
    </Sheet>
  )
}

export function SetBalanceSheet({ txs, onClose, onSaved }: { txs: { amount: number | string; date: string; wallet_id?: string | null }[]; onClose: () => void; onSaved: () => void }) {
  const { user, currencySymbol } = useSystem()
  const [amount, setAmount] = useState("")
  const [busy, setBusy] = useState(false)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const value = parseFlexibleAmount(amount)
    if (value === null || !user) return toast.error(tr("Type what is in the account now."))
    setBusy(true)
    const { error } = await supabase
      .from("account_balance")
      .upsert({ ...snapshotFor(value, txs), user_id: user.id }, { onConflict: "user_id,date" })
    setBusy(false)
    if (error) return toast.error(tr("Could not save the balance."))
    toast.success(tr("Balance updated."))
    announce()
    onSaved()
    onClose()
  }

  return (
    <Sheet title={tr("Correct the balance")} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">{tr("What is in your account right now (")}{currencySymbol})</span>
          <input autoFocus className={field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <p className="text-xs text-muted-foreground">{tr("Your transactions stay as they are. The balance counts from this figure.")}</p>
        <button type="submit" disabled={busy} className={primary}>{tr("Save balance")}</button>
      </form>
    </Sheet>
  )
}
