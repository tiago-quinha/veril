"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import { useSystem } from "@/lib/SystemContext"
import { suggestSplit, type SplitTx } from "@/lib/split"
import { t as tr } from "@/lib/i18n"

const DISMISSED_KEY = "veril_split_dismissed"

const readDismissed = (): number[] => {
  try { return JSON.parse(localStorage.getItem(DISMISSED_KEY) || "[]") } catch { return [] }
}

/** Asks once whether money that came in is someone paying back their share. */
export function SplitPrompt() {
  const { user, profile, currencySymbol } = useSystem()
  const router = useRouter()
  const [match, setMatch] = useState<{ expense: SplitTx; payback: SplitTx } | null>(null)
  const [busy, setBusy] = useState(false)
  const salary = profile?.paycheck_keyword || "SALARY"

  const load = useCallback(async () => {
    if (!user) return
    const { data } = await supabase
      .from("tracker_expense")
      .select("id, amount, merchant, date, raw_text")
      .eq("user_id", user.id)
      .is("wallet_id", null)
      .gte("date", new Date(Date.now() - 7 * 86_400_000).toISOString())
    setMatch(suggestSplit((data as SplitTx[]) || [], salary, new Set(readDismissed())))
  }, [user, salary])

  useEffect(() => { load() }, [load])

  const dismiss = () => {
    if (!match) return
    localStorage.setItem(DISMISSED_KEY, JSON.stringify([...readDismissed(), match.payback.id].slice(-100)))
    load()
  }

  // The expense shrinks by the share and the incoming line goes away: the balance stays the same.
  const accept = async () => {
    if (!match || busy) return
    setBusy(true)
    const { expense, payback } = match
    // keep the capture reference so the bank listener cannot add the payback again
    const refs = (payback.raw_text || "").match(/\[ref:[^\]]+\]/g)?.join(" ") || ""
    const { error } = await supabase.from("tracker_expense").update({
      amount: Math.round((Number(expense.amount) + Number(payback.amount)) * 100) / 100,
      raw_text: `${expense.raw_text || ""} ${refs}`.trim(),
    }).eq("id", expense.id)
    const removed = error ? { error } : await supabase.from("tracker_expense").delete().eq("id", payback.id)
    setBusy(false)
    if (removed.error) return toast.error(tr("Could not split that expense."))
    toast.success(tr("{Expense} now counts {currencySymbol}{v2}", { Expense: expense.merchant || "Expense", currencySymbol: currencySymbol, v2: Math.abs(Number(expense.amount) + Number(payback.amount)).toFixed(2) }))
    await load()
    router.refresh()
  }

  return (
    <AnimatePresence>
      {match && (
        <motion.div
          key={match.payback.id}
          initial={{ opacity: 0, y: -12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.98 }}
          transition={{ type: "spring", stiffness: 260, damping: 24 }}
          className="border border-border bg-card/40 p-4 space-y-3"
        >
          <p className="text-sm">
            <strong className="font-mono">{currencySymbol}{Number(match.payback.amount).toFixed(2)}</strong>{tr(" came in. Is it a share of")}{" "}
            <strong>{match.expense.merchant || tr("your expense")}</strong>{" "}
            <span className="font-mono">({currencySymbol}{Math.abs(Number(match.expense.amount)).toFixed(2)})</span>?
          </p>
          <div className="flex gap-2">
            <button onClick={accept} disabled={busy} className="px-5 py-2 bg-foreground text-background text-[11px] font-mono font-bold uppercase cursor-pointer disabled:opacity-50">{tr("Yes")}</button>
            <button onClick={dismiss} disabled={busy} className="px-5 py-2 border border-border text-[11px] font-mono font-bold uppercase cursor-pointer hover:border-foreground">{tr("No")}</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
