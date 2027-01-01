"use client"

import { useCallback, useEffect, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { CreditCard, Plus, X } from "lucide-react"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import { useSystem } from "@/lib/SystemContext"
import { PrivacyValue } from "@/components/ui/privacy-value"
import { CARD_STYLES, WalletCard, cardStyle } from "@/components/WalletCard"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { appLabel, mainBalance, pendingSources, walletBalance, type Wallet } from "@/lib/wallets"
import { cn } from "@/lib/utils"

const MAIN = "main"
const EASE = [0.22, 1, 0.36, 1] as const

interface Tx { id: number; amount: number; merchant: string | null; date: string; wallet_id: string | null; source_app: string | null }

export function CardsView() {
  const { user, currencySymbol } = useSystem()
  const [wallets, setWallets] = useState<Wallet[]>([])
  const [routes, setRoutes] = useState<{ source_app: string }[]>([])
  const [txs, setTxs] = useState<Tx[]>([])
  const [snapshots, setSnapshots] = useState<{ amount: number; date: string }[]>([])
  const [index, setIndex] = useState(0)
  const [flippedId, setFlippedId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [form, setForm] = useState({ name: "", balance: "", last4: "", style: "ember" })
  const [expense, setExpense] = useState({ merchant: "", amount: "" })

  const load = useCallback(async () => {
    if (!user) return
    const [w, r, t, b] = await Promise.all([
      supabase.from("wallets").select("*").eq("user_id", user.id).order("created_at"),
      supabase.from("wallet_routes").select("source_app").eq("user_id", user.id),
      supabase.from("tracker_expense").select("id, amount, merchant, date, wallet_id, source_app")
        .eq("user_id", user.id).order("date", { ascending: false }).limit(1000),
      supabase.from("account_balance").select("amount, date").eq("user_id", user.id),
    ])
    if (w.error) toast.error("Could not load your cards.")
    setWallets((w.data as Wallet[]) || [])
    setRoutes((r.data as { source_app: string }[]) || [])
    setTxs((t.data as Tx[]) || [])
    setSnapshots((b.data as { amount: number; date: string }[]) || [])
    setLoaded(true)
  }, [user])

  useEffect(() => { load() }, [load])

  const cards = [
    { id: MAIN, name: "Main", last4: null as string | null, style: "graphite", since: undefined as string | undefined, balance: mainBalance(snapshots, txs) },
    ...wallets.map((w) => ({ id: w.id, name: w.name, last4: w.last4, style: w.style, since: new Date(w.opening_date).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }), balance: walletBalance(w, txs) })),
  ]
  const active = cards[Math.min(index, cards.length - 1)]
  const activeTxs = txs.filter((t) => (t.wallet_id ?? MAIN) === active.id).slice(0, 10)
  const pending = wallets.length > 0 ? pendingSources(txs, routes)[0] : undefined

  const createCard = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !form.name.trim()) return
    const { error } = await supabase.from("wallets").insert({
      user_id: user.id,
      name: form.name.trim(),
      style: form.style,
      last4: /^\d{4}$/.test(form.last4) ? form.last4 : null,
      opening_balance: parseFloat(form.balance.replace(",", ".")) || 0,
    })
    if (error) return toast.error("Could not create the card.")
    setIsCreating(false)
    setForm({ name: "", balance: "", last4: "", style: "ember" })
    await load()
    setIndex(cards.length)
  }

  // Remember the card for this banking app and move what it already captured.
  const assign = async (source: string, walletId: string | null) => {
    if (!user) return
    const { error } = await supabase.from("wallet_routes").upsert({ user_id: user.id, source_app: source, wallet_id: walletId })
    if (error) return toast.error("Could not save that choice.")
    if (walletId) await supabase.from("tracker_expense").update({ wallet_id: walletId }).eq("user_id", user.id).eq("source_app", source)
    await load()
  }

  const addExpense = async (e: React.FormEvent) => {
    e.preventDefault()
    const amount = parseFloat(expense.amount.replace(",", "."))
    if (!user || !amount || !expense.merchant.trim()) return
    const { error } = await supabase.from("tracker_expense").insert({
      user_id: user.id,
      merchant: expense.merchant.trim(),
      amount: -Math.abs(amount),
      date: new Date().toISOString(),
      wallet_id: active.id === MAIN ? null : active.id,
      source: "manual",
    })
    if (error) return toast.error("Could not add the expense.")
    setExpense({ merchant: "", amount: "" })
    await load()
  }

  const removeCard = async () => {
    if (active.id === MAIN || !confirm(`Remove "${active.name}"? Its transactions move back to Main.`)) return
    const { error } = await supabase.from("wallets").delete().eq("id", active.id)
    if (error) return toast.error("Could not remove the card.")
    setIndex(0)
    await load()
  }

  return (
    <div className="space-y-6 md:space-y-8 max-w-xl mx-auto w-full p-3.5 md:p-6 pb-36 md:pb-8">
      <header className="space-y-2">
        <div className="flex items-center gap-3 text-[9px] md:text-[10px] font-mono tracking-[0.2em] uppercase text-muted-foreground">
          <CreditCard className="h-3.5 w-3.5" /> Separate accounts
        </div>
        <h1 className="text-4xl md:text-5xl font-bold tracking-tighter uppercase leading-none font-sans">Cards</h1>
      </header>

      {/* Which card is this banking app? Asked once per app. */}
      <AnimatePresence>
        {pending && (
          <motion.div
            key={pending}
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="surface-instrument rounded-[10px] p-4 space-y-3"
          >
            <p className="text-sm">Which card are <strong>{appLabel(pending)}</strong> payments?</p>
            <div className="flex flex-wrap gap-2">
              {cards.map((c, i) => (
                <motion.button
                  key={c.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.06 * i, ease: EASE }}
                  whileTap={{ scale: 0.94 }}
                  onClick={() => assign(pending, c.id === MAIN ? null : c.id)}
                  className="flex items-center gap-2 h-9 px-3 rounded-[10px] surface-elevated text-xs font-semibold cursor-pointer"
                >
                  <span className="h-3.5 w-[22px] rounded-[4px]" style={{ background: cardStyle(c.style).face }} />
                  {c.name}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Carousel: the active card in front, the others stepped back */}
      <div className="relative h-[250px] -mx-3.5 md:-mx-6 overflow-hidden" style={{ perspective: 1400 }}>
        {loaded && cards.map((c, i) => {
          const offset = i - Math.min(index, cards.length - 1)
          return (
            // Outer layer places the card, inner layer takes the drag: both need "x"
            <motion.div
              key={c.id}
              className="absolute inset-x-0 top-4 mx-auto w-[78%] max-w-[340px]"
              style={{ zIndex: 20 - Math.abs(offset) }}
              initial={{ opacity: 0, rotateY: -360, scale: 0.55, y: 40 }}
              animate={{
                x: `${offset * 106}%`,
                scale: offset === 0 ? 1 : 0.84,
                rotateY: offset * -22,
                opacity: Math.abs(offset) > 1 ? 0 : offset === 0 ? 1 : 0.45,
                y: 0,
              }}
              transition={{
                duration: 0.65,
                ease: EASE,
                rotateY: { duration: loaded ? 1.5 : 0.65, ease: EASE },
                opacity: { duration: 0.8 },
              }}
            >
              <motion.div
                className="cursor-grab active:cursor-grabbing"
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.35}
                onDragEnd={(_, info) => {
                  if (info.offset.x < -50) setIndex((v) => Math.min(cards.length - 1, v + 1))
                  else if (info.offset.x > 50) setIndex((v) => Math.max(0, v - 1))
                }}
                // tap the card in front to see its back
                onTap={() => (offset === 0 ? setFlippedId((v) => (v === c.id ? null : c.id)) : setIndex(i))}
              >
                <WalletCard name={c.name} last4={c.last4} styleKey={c.style} balance={c.balance} symbol={currencySymbol} since={c.since} flipped={flippedId === c.id} />
              </motion.div>
            </motion.div>
          )
        })}
      </div>

      <div className="flex items-center justify-center gap-2">
        {cards.map((c, i) => (
          <button
            key={c.id}
            aria-label={`Show ${c.name}`}
            onClick={() => setIndex(i)}
            className={cn("h-1.5 rounded-full transition-all cursor-pointer", c.id === active.id ? "w-6 bg-foreground" : "w-1.5 bg-muted-foreground/40")}
          />
        ))}
        <button
          onClick={() => setIsCreating(true)}
          className="ml-3 flex items-center gap-1.5 h-8 px-3 rounded-[7px] surface-instrument text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer"
        >
          <Plus className="h-3 w-3" /> Add card
        </button>
      </div>

      <form onSubmit={addExpense} className="flex gap-2">
        <Input aria-label="Where" placeholder={`Spent on ${active.name}…`} value={expense.merchant} onChange={(e) => setExpense({ ...expense, merchant: e.target.value })} className="flex-1 h-10 rounded-[10px] surface-instrument" />
        <Input aria-label="Amount" inputMode="decimal" placeholder="0.00" value={expense.amount} onChange={(e) => setExpense({ ...expense, amount: e.target.value })} className="w-24 h-10 rounded-[10px] surface-instrument font-mono" />
        <button type="submit" className="h-10 px-4 rounded-[7px] bg-foreground text-background text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer">Add</button>
      </form>

      <section className="space-y-2">
        <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">Latest 10</h2>
        <ul className="rounded-[10px] surface-instrument divide-y divide-border/40 overflow-hidden">
          {activeTxs.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{t.merchant || "No name"}</p>
                <p className="text-[10px] font-mono text-muted-foreground">{new Date(t.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</p>
              </div>
              <span className={cn("font-mono text-xs font-bold shrink-0", t.amount > 0 && "text-emerald-500")}>
                <PrivacyValue>{t.amount < 0 ? "-" : "+"}{currencySymbol}{Math.abs(t.amount).toFixed(2)}</PrivacyValue>
              </span>
            </li>
          ))}
          {loaded && activeTxs.length === 0 && <li className="py-6 text-center text-xs text-muted-foreground">Nothing on this card yet.</li>}
        </ul>
      </section>

      {active.id !== MAIN && (
        <button onClick={removeCard} className="text-[10px] font-mono uppercase text-muted-foreground hover:text-destructive cursor-pointer">Remove this card</button>
      )}

      <AnimatePresence>
        {isCreating && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsCreating(false)} className="fixed inset-0 z-[100020] bg-black/75 backdrop-blur-sm flex items-end justify-center">
            <motion.form
              onSubmit={createCard}
              onClick={(e) => e.stopPropagation()}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.5, ease: EASE }}
              className="w-full max-w-md bg-[#09090b] border-t border-border rounded-t-2xl p-5 space-y-4 max-h-[92dvh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-mono font-bold uppercase tracking-widest">New card</h3>
                <button type="button" aria-label="Close" onClick={() => setIsCreating(false)} className="cursor-pointer"><X className="h-4 w-4" /></button>
              </div>
              <div style={{ perspective: 1200 }} className="px-6">
                <motion.div key={form.style} initial={{ rotateY: -110, opacity: 0.4 }} animate={{ rotateY: 0, opacity: 1 }} transition={{ duration: 1.1, ease: EASE }}>
                  <WalletCard name={form.name} last4={form.last4} styleKey={form.style} balance={parseFloat(form.balance.replace(",", ".")) || 0} symbol={currencySymbol} />
                </motion.div>
              </div>
              <div className="flex justify-between px-1 py-1">
                {Object.keys(CARD_STYLES).map((key) => (
                  // a ring, not a border: the gradient must stop at the circle
                  <button key={key} type="button" aria-label={key} aria-pressed={form.style === key} onClick={() => setForm({ ...form, style: key })} className={cn("h-8 w-8 rounded-full cursor-pointer transition-shadow duration-300", form.style === key && "ring-2 ring-foreground ring-offset-2 ring-offset-[#09090b]")} style={{ background: CARD_STYLES[key].face }} />
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="card-name" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Name</Label>
                <Input id="card-name" required maxLength={30} placeholder="Meal card" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="card-balance" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Balance now</Label>
                  <Input id="card-balance" inputMode="decimal" placeholder="0.00" value={form.balance} onChange={(e) => setForm({ ...form, balance: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="card-last4" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">4 digits (optional)</Label>
                  <Input id="card-last4" inputMode="numeric" maxLength={4} placeholder="1234" value={form.last4} onChange={(e) => setForm({ ...form, last4: e.target.value.replace(/\D/g, "") })} />
                </div>
              </div>
              <button type="submit" className="w-full h-12 rounded-xl bg-foreground text-background text-xs font-mono font-bold uppercase tracking-wider cursor-pointer">Create card</button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
