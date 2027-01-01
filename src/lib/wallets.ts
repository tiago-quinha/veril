import { BANKING_APPS_REGISTRY } from "./banking-apps-registry"

export interface Wallet {
  id: string
  name: string
  style: string
  last4: string | null
  opening_balance: number | string
  opening_date: string
}

interface Movement { wallet_id?: string | null; amount: number | string; date: string }

const num = (v: number | string) => parseFloat(String(v)) || 0
const cents = (v: number) => Math.round(v * 100) / 100

/** A card's balance: what it had when added, plus what moved on it since. */
export function walletBalance(wallet: Pick<Wallet, "id" | "opening_balance" | "opening_date">, txs: Movement[]): number {
  const since = new Date(wallet.opening_date).getTime()
  return cents(txs.reduce(
    (sum, tx) => (tx.wallet_id === wallet.id && new Date(tx.date).getTime() >= since ? sum + num(tx.amount) : sum),
    num(wallet.opening_balance),
  ))
}

/** The main account: latest balance snapshot plus main-account movements since. */
export function mainBalance(snapshots: { amount: number | string; date: string }[], txs: Movement[]): number {
  const latest = [...snapshots].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]
  const since = latest ? new Date(latest.date).getTime() : -Infinity
  return cents(txs.reduce(
    (sum, tx) => (!tx.wallet_id && new Date(tx.date).getTime() >= since ? sum + num(tx.amount) : sum),
    latest ? num(latest.amount) : 0,
  ))
}

/** Banking apps that have captured something but have no card chosen yet. */
export function pendingSources(txs: { source_app?: string | null }[], routes: { source_app: string }[]): string[] {
  const known = new Set(routes.map((r) => r.source_app))
  return [...new Set(txs.map((t) => t.source_app).filter((s): s is string => !!s && !known.has(s)))]
}

export function appLabel(source: string): string {
  const preset = BANKING_APPS_REGISTRY.find((a) => a.package === source)
  return preset ? preset.name : source.split(".").pop() || source
}
