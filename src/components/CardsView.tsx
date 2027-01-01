"use client"

import { useCallback, useEffect, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Flame, Plus, X } from "lucide-react"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import { EditTransactionSheet } from "@/components/EditSheets"
import { useSystem } from "@/lib/SystemContext"
import { MerchantTile } from "@/components/ui/merchant-tile"
import { enrichMerchant, formatSourceLabel } from "@/lib/merchant-enrichment"
import { PrivacyValue } from "@/components/ui/privacy-value"
import { CARD_STYLES, WalletCard, cardStyle } from "@/components/WalletCard"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { appLabel, mainBalance, pendingSources, walletBalance, type Wallet } from "@/lib/wallets"
import { cn } from "@/lib/utils"
import { t as tr, getLocale, dec } from "@/lib/i18n"

const MAIN = "main"
const EASE = [0.22, 1, 0.36, 1] as const

interface Tx { id: number; amount: number; merchant: string | null; date: string; wallet_id: string | null; source_app: string | null; source: string | null; is_anomaly: boolean | null }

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
  const [editing, setEditing] = useState<Tx | null>(null)
  const [form, setForm] = useState({ name: "", balance: "", last4: "", style: "ember" })

  const load = useCallback(async () => {
    if (!user) return
    const [w, r, t, b] = await Promise.all([
      supabase.from("wallets").select("*").eq("user_id", user.id).order("created_at"),
      supabase.from("wallet_routes").select("source_app").eq("user_id", user.id),
      supabase.from("tracker_expense").select("id, amount, merchant, date, wallet_id, source_app, source, is_anomaly")
        .eq("user_id", user.id).order("date", { ascending: false }).limit(1000),
      supabase.from("account_balance").select("amount, date").eq("user_id", user.id),
    ])
    if (w.error) toast.error(tr("Could not load your cards."))
    setWallets((w.data as Wallet[]) || [])
    setRoutes((r.data as { source_app: string }[]) || [])
    setTxs((t.data as Tx[]) || [])
    setSnapshots((b.data as { amount: number; date: string }[]) || [])
    setLoaded(true)
  }, [user])

  useEffect(() => { load() }, [load])

  const cards = [
    { id: MAIN, name: tr("Main"), last4: null as string | null, style: "graphite", since: undefined as string | undefined, balance: mainBalance(snapshots, txs) },
    ...wallets.map((w) => ({ id: w.id, name: w.name, last4: w.last4, style: w.style, since: new Date(w.opening_date).toLocaleDateString(getLocale(), { day: "2-digit", month: "short" }), balance: walletBalance(w, txs) })),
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
    if (error) return toast.error(tr("Could not create the card."))
    setIsCreating(false)
    setForm({ name: "", balance: "", last4: "", style: "ember" })
    await load()
    setIndex(cards.length)
  }

  // Remember the card for this banking app and move what it already captured.
  const assign = async (source: string, walletId: string | null) => {
    if (!user) return
    const { error } = await supabase.from("wallet_routes").upsert({ user_id: user.id, source_app: source, wallet_id: walletId })
    if (error) return toast.error(tr("Could not save that choice."))
    if (walletId) await supabase.from("tracker_expense").update({ wallet_id: walletId }).eq("user_id", user.id).eq("source_app", source)
    await load()
  }

  const removeCard = async () => {
    if (active.id === MAIN || !confirm(tr("Remove \"{name}\"? Its transactions move back to Main.", { name: active.name }))) return
    const { error } = await supabase.from("wallets").delete().eq("id", active.id)
    if (error) return toast.error(tr("Could not remove the card."))
    setIndex(0)
    await load()
  }

  return (
    <div className="mx-auto max-w-[1500px] w-full p-3.5 md:p-6 pb-36 md:pb-8">
      <header className="border-b border-foreground/10 pb-3.5 md:pb-5">
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tighter uppercase leading-none">{tr("Cards")}</h1>
      </header>
      <div className="mx-auto max-w-xl w-full space-y-4 md:space-y-6 pt-4 md:pt-6">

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
            <p className="text-sm">{tr("Which card are ")}<strong>{appLabel(pending)}</strong>{tr(" payments?")}</p>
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
      <div className="relative h-[clamp(200px,62vw,250px)] -mx-3.5 md:-mx-6 overflow-hidden" style={{ perspective: 1400 }}>
        {loaded && cards.map((c, i) => {
          const offset = i - Math.min(index, cards.length - 1)
          return (
            // Outer layer places the card, inner layer takes the drag: both need "x"
            <motion.div
              key={c.id}
              className="absolute inset-x-0 top-1 mx-auto w-[78%] max-w-[340px]"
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
            aria-label={tr("Show {name}", { name: c.name })}
            onClick={() => setIndex(i)}
            className={cn("h-1.5 rounded-full transition-all cursor-pointer", c.id === active.id ? "w-6 bg-foreground" : "w-1.5 bg-muted-foreground/40")}
          />
        ))}
        <button
          onClick={() => setIsCreating(true)}
          className="ml-3 flex items-center gap-1.5 h-8 px-3 rounded-[7px] surface-instrument text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer"
        >
          <Plus className="h-3 w-3" />{tr(" Add card")}</button>
      </div>

      <section className="space-y-2">
        <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">{tr("Latest 10")}</h2>
        <ul className="space-y-2">
          {activeTxs.map((t) => (
            <li key={t.id} role="button" tabIndex={0} onClick={() => setEditing(t)} onKeyDown={(e) => e.key === "Enter" && setEditing(t)} className="p-3.5 rounded-[10px] surface-instrument flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-2.5 min-w-0">
                <MerchantTile merchant={t.merchant || ""} size="sm" />
                <div className="min-w-0">
                  <p className="font-sans text-[13px] font-medium truncate">{t.merchant ? enrichMerchant(t.merchant).displayName : tr("No name")}</p>
                  <p className="text-[10px] text-muted-foreground font-mono flex items-center gap-1.5 mt-0.5">
                    <span>{new Date(t.date).toLocaleDateString(getLocale(), { day: "2-digit", month: "short" })}</span>
                    <span className="opacity-35">·</span>
                    <span className="text-[9px] truncate">{formatSourceLabel(t.source)}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {t.is_anomaly && <Flame className="h-3.5 w-3.5 text-amber-400" aria-label={tr("One-off")} />}
                <span className={cn("font-mono text-xs font-bold tracking-tight", t.amount > 0 && "text-emerald-500")}>
                  <PrivacyValue>{t.amount < 0 ? "-" : "+"}{currencySymbol}{dec(Math.abs(t.amount), 2)}</PrivacyValue>
                </span>
              </div>
            </li>
          ))}
          {loaded && activeTxs.length === 0 && <li className="py-6 text-center text-xs text-muted-foreground">{tr("Nothing on this card yet.")}</li>}
        </ul>
      </section>

      {active.id !== MAIN && (
        <button onClick={removeCard} className="text-[10px] font-mono uppercase text-muted-foreground hover:text-destructive cursor-pointer">{tr("Remove this card")}</button>
      )}

      </div>

      {editing && <EditTransactionSheet tx={editing} onClose={() => setEditing(null)} onSaved={load} />}

      <AnimatePresence>
        {isCreating && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsCreating(false)} className="fixed inset-0 z-[100020] bg-black/70 backdrop-blur-sm flex items-end justify-center">
            <motion.form
              onSubmit={createCard}
              onClick={(e) => e.stopPropagation()}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.5, ease: EASE }}
              className="w-full max-w-md bg-popover dark:bg-[#101015] border-t border-border rounded-t-2xl p-5 space-y-4 max-h-[92dvh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-mono font-bold uppercase tracking-widest">{tr("New card")}</h3>
                <button type="button" aria-label={tr("Close")} onClick={() => setIsCreating(false)} className="cursor-pointer"><X className="h-4 w-4" /></button>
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
                <Label htmlFor="card-name" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">{tr("Name")}</Label>
                <Input id="card-name" required maxLength={30} placeholder={tr("Meal card")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="card-balance" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">{tr("Balance now")}</Label>
                  <Input id="card-balance" inputMode="decimal" placeholder={dec(0, 2)} value={form.balance} onChange={(e) => setForm({ ...form, balance: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="card-last4" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">{tr("4 digits (optional)")}</Label>
                  <Input id="card-last4" inputMode="numeric" maxLength={4} placeholder="1234" value={form.last4} onChange={(e) => setForm({ ...form, last4: e.target.value.replace(/\D/g, "") })} />
                </div>
              </div>
              <button type="submit" className="w-full h-12 rounded-xl bg-foreground text-background text-xs font-mono font-bold uppercase tracking-wider cursor-pointer">{tr("Create card")}</button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
