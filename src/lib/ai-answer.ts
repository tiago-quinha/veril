import type { Voice } from "./voice"
import { enrichMerchant } from "./merchant-enrichment"

/** What the assistant is given about the past, and what is let through from its answer. */

type Row = { date: string; amount: number | string; category_id?: number | string | null; merchant?: string | null }

/** Amounts and percentages to emphasise, with either decimal separator. */
const NUMBER = String.raw`\d+(?:[.,\u00a0\u202f]\d+)*`
export const FIGURE = String.raw`(?:[+-]?(?:€|\$|£)${NUMBER}(?:\s*/\s*(?:day|month|mo|yr|dia|mês|d)\b)?|[+-]?\b${NUMBER}%)`

export function historyBlock(rows: Row[], categoryNames: Map<string, string>, money: string, runningMonth?: string): string {
  const months = new Map<string, { in: number; out: number; cats: Map<string, number>; largest?: Row }>()
  for (const row of rows) {
    const amount = Number(row.amount) || 0
    const key = String(row.date).slice(0, 7)
    const month = months.get(key) ?? { in: 0, out: 0, cats: new Map<string, number>() }
    months.set(key, month)
    if (amount > 0) month.in += amount
    else {
      month.out -= amount
      if (row.merchant && amount < Number(month.largest?.amount ?? 0)) month.largest = row
      const name = categoryNames.get(String(row.category_id)) ?? "Uncategorized"
      month.cats.set(name, (month.cats.get(name) ?? 0) - amount)
    }
  }
  if (months.size === 0) return ""

  const show = (v: number) => `${v < 0 ? "-" : ""}${money}${Math.abs(v).toFixed(2)}`
  const line = (label: string, i: number, o: number) => `${label}: in ${show(i)}, out ${show(o)}, net ${show(i - o)}`
  const ordered = [...months.entries()].sort(([a], [b]) => a.localeCompare(b))
  const total = ordered.reduce((t, [, m]) => ({ in: t.in + m.in, out: t.out + m.out }), { in: 0, out: 0 })

  // The month still running would drag the recent average down
  const complete = ordered.filter(([key]) => key !== runningMonth)
  const half = Math.floor(complete.length / 2)
  const average = (part: typeof complete) =>
    line(`AVERAGE PER MONTH, ${part[0][0]} to ${part[part.length - 1][0]}`,
      part.reduce((s, [, m]) => s + m.in, 0) / part.length,
      part.reduce((s, [, m]) => s + m.out, 0) / part.length)
  const trend = half > 0 ? [average(complete.slice(0, half)), average(complete.slice(-half))] : []

  return [
    "FULL HISTORY BY MONTH (every transaction on the main account; money in includes repayments from friends):",
    ...ordered.map(([key, m]) => {
      const top = [...m.cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([n, v]) => `${n} ${show(v)}`)
      const big = m.largest ? ` | largest purchase: ${shopName(m.largest)} ${show(-Number(m.largest.amount))} on ${String(m.largest.date).slice(0, 10)}` : ""
      return `- ${line(key, m.in, m.out)} | ${top.join(", ")}${big}`
    }),
    line(`${ordered.length} months`, total.in, total.out),
    `There are no records before ${ordered[0][0]}.`,
    ...trend,
  ].join("\n")
}

const shopName = (row: Row) => enrichMerchant(row.merchant || "Unknown").displayName

const plainWords = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3)

/** Count, total and last purchase of each shop, so the model never adds rows up. Shops named in the question also come month by month. */
export function merchantsBlock(rows: Row[], money: string, question: string): string {
  const shops = new Map<string, Row[]>()
  for (const row of rows) {
    if (!(Number(row.amount) < 0)) continue
    const name = shopName(row)
    shops.set(name, [...(shops.get(name) ?? []), row])
  }
  if (shops.size === 0) return ""

  const show = (v: number) => `${money}${v.toFixed(2)}`
  const total = (part: Row[]) => part.reduce((s, r) => s - Number(r.amount), 0)
  const asked = new Set(plainWords(question))
  const isAsked = (name: string) => plainWords(name).some((w) => asked.has(w))

  return [
    "TOTALS BY SHOP (whole history, already added up):",
    ...[...shops.entries()]
      .sort(([a, x], [b, y]) => Number(isAsked(b)) - Number(isAsked(a)) || y.length - x.length)
      .slice(0, 80)
      .map(([name, list]) => {
        const last = list.reduce((a, b) => (String(b.date) > String(a.date) ? b : a))
        const months = new Map<string, Row[]>()
        if (isAsked(name)) for (const r of list) {
          const key = String(r.date).slice(0, 7)
          months.set(key, [...(months.get(key) ?? []), r])
        }
        const byMonth = [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([m, part]) => `${m} ${show(total(part))} (${part.length})`)
        return `- ${name}: ${list.length} ${list.length === 1 ? "purchase" : "purchases"}, ${show(total(list))} in total, last ${String(last.date).slice(0, 10)} ${show(-Number(last.amount))}${byMonth.length ? ` | by month: ${byMonth.join(", ")}` : ""}`
      }),
  ].join("\n")
}

/** Savings goals and debts, kept next to the memories in the profile. */
export function savingsBlock(journal: any, money: string): string {
  const show = (v: unknown) => `${money}${(Number(v) || 0).toFixed(2)}`
  const pockets = Array.isArray(journal?.pockets) ? journal.pockets : []
  const debts = Array.isArray(journal?.liabilities) ? journal.liabilities : []
  return [
    ...(pockets.length ? ["SAVINGS GOALS:", ...pockets.map((p: any) =>
      `- ${p.name}: ${show(p.savedAmount)} saved of ${show(p.targetAmount)}, ${show(Math.max(0, (Number(p.targetAmount) || 0) - (Number(p.savedAmount) || 0)))} to go${p.monthlyContribution ? `, ${show(p.monthlyContribution)} a month` : ""}${p.targetDate ? `, by ${p.targetDate}` : ""}`)] : []),
    ...(debts.length ? ["DEBTS:", ...debts.map((d: any) =>
      `- ${d.name}: ${show(d.balance)} owed${d.monthlyPayment ? `, ${show(d.monthlyPayment)} a month` : ""}${d.apr ? `, ${d.apr}% a year` : ""}`)] : []),
  ].join("\n")
}

const NEEDS: Record<string, string[]> = {
  recategorize_merchant: ["merchant", "categoryId"],
  recategorize_transaction: ["transactionId", "categoryId"],
  toggle_anomaly: ["transactionId"],
  edit_transaction: ["transactionId"],
  delete_transaction: ["transactionId"],
  set_budget: ["categoryId", "amount"],
  create_category: ["name"],
  manage_pocket: ["name"],
  save_memory_override: ["content"],
  update_targets: [],
}
const TARGETS = ["targetMonthlySpend", "targetMonthlyIncome", "halfLifeDays"]

export function usableActions<T>(actions: T[] | null | undefined): T[] | null {
  const given = (v: unknown) => v !== undefined && v !== null && v !== ""
  const kept = (Array.isArray(actions) ? actions : []).filter((action: any) => {
    const needs = NEEDS[action?.type]
    const payload = action?.payload
    if (!needs || !payload) return false
    // A card that changes nothing is not worth a tap
    const plain = (v: unknown) => String(v).replace(/\s+/g, "").toLowerCase()
    if (given(action.before) && given(action.after) && plain(action.before) === plain(action.after)) return false
    if (action.type === "update_targets") return TARGETS.some(k => given(payload[k]))
    return needs.every(k => given(payload[k]))
  })
  return kept.length ? kept : null
}

interface ActionContext {
  categories: { id: number | string; name: string }[]
  limits: Map<string, number>
  transactions: Row[] & { id?: number | string; merchant?: string }[]
  money: string
  voice: Voice
}

/** The card shows what will really run. Whatever the model wrote about it is thrown away. */
export function describeActions<T>(actions: T[] | null, { categories, limits, transactions, money, voice: { t, dec } }: ActionContext): T[] | null {
  const show = (v: unknown) => `${Number(v) < 0 ? "-" : ""}${money}${dec(Math.abs(Number(v) || 0))}`
  const categoryOf = (id: unknown) => categories.find((c) => String(c.id) === String(id))?.name ?? t("No category")
  return usableActions((actions ?? []).map((action: any) => {
    const p = action?.payload ?? {}
    const tx = transactions.find((row: any) => String(row.id) === String(p.transactionId)) as any
    const which = tx ? `${tx.merchant} · ${show(tx.amount)} · ${String(tx.date).slice(0, 10)}` : t("A transaction that was not found")
    const card: Record<string, () => { title: string; description?: string; before?: string; after?: string }> = {
      recategorize_merchant: () => ({ title: t("Change the category of every purchase at {0}", { "0": p.merchant }), after: categoryOf(p.categoryId) }),
      recategorize_transaction: () => ({ title: t("Change the category"), description: which, before: categoryOf(tx?.category_id), after: categoryOf(p.categoryId) }),
      toggle_anomaly: () => ({ title: p.isAnomaly === false ? t("Count it as everyday spending") : t("Mark as a one-off"), description: which }),
      edit_transaction: () => ({
        title: t("Edit the transaction"), description: which,
        after: [p.merchant, p.amount !== undefined && p.amount !== null ? show(p.amount) : null, p.date].filter(Boolean).join(" · "),
      }),
      delete_transaction: () => ({ title: t("Delete the transaction"), description: which }),
      set_budget: () => ({ title: t("Limit for {0}", { "0": categoryOf(p.categoryId) }), before: limits.get(String(p.categoryId)) ? show(limits.get(String(p.categoryId))) : undefined, after: show(p.amount) }),
      create_category: () => ({ title: t("Create the category {0}", { "0": p.name }) }),
      manage_pocket: () => ({
        title: t("Savings goal {0}", { "0": p.name }),
        after: [p.addAmount ? `+${show(p.addAmount)}` : null, p.savedAmount ? show(p.savedAmount) : null, p.targetAmount ? t("goal {0}", { "0": show(p.targetAmount) }) : null].filter(Boolean).join(" · ") || undefined,
      }),
      save_memory_override: () => ({ title: t("Save to memory"), description: String(p.content ?? "") }),
      update_targets: () => ({
        title: t("Change your monthly targets"),
        after: [p.targetMonthlySpend ? t("spend {0}", { "0": show(p.targetMonthlySpend) }) : null, p.targetMonthlyIncome ? t("income {0}", { "0": show(p.targetMonthlyIncome) }) : null, p.halfLifeDays ? t("{0} days", { "0": p.halfLifeDays }) : null].filter(Boolean).join(" · "),
      }),
    }
    const text = card[action?.type]?.() ?? { title: "" }
    return { ...action, title: text.title, description: text.description, before: text.before, after: text.after }
  }) as T[])
}
