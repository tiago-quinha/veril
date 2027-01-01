/** What the assistant is given about the past, and what is let through from its answer. */

type Row = { date: string; amount: number | string; category_id?: number | string | null }

/** Amounts and percentages to emphasise, with either decimal separator. */
const NUMBER = String.raw`\d+(?:[.,\u00a0\u202f]\d+)*`
export const FIGURE = String.raw`(?:[+-]?(?:€|\$|£)${NUMBER}(?:\s*/\s*(?:day|month|mo|yr|dia|mês|d)\b)?|[+-]?\b${NUMBER}%)`

export function historyBlock(rows: Row[], categoryNames: Map<string, string>, money: string, runningMonth?: string): string {
  const months = new Map<string, { in: number; out: number; cats: Map<string, number> }>()
  for (const row of rows) {
    const amount = Number(row.amount) || 0
    const key = String(row.date).slice(0, 7)
    const month = months.get(key) ?? { in: 0, out: 0, cats: new Map<string, number>() }
    months.set(key, month)
    if (amount > 0) month.in += amount
    else {
      month.out -= amount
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
      const top = [...m.cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, v]) => `${n} ${show(v)}`)
      return `- ${line(key, m.in, m.out)} | ${top.join(", ")}`
    }),
    line(`${ordered.length} months`, total.in, total.out),
    ...trend,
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
