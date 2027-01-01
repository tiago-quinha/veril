export interface SplitTx { id: number; amount: number | string; merchant: string | null; date: string; raw_text?: string | null }

const DAY = 86_400_000

/**
 * "Is this the other person's half of dinner?" Money that arrives within three
 * days of a big expense and is a clean share of it (a half, a third... an eighth).
 */
export function suggestSplit<T extends SplitTx>(
  txs: T[],
  salaryKeyword: string,
  dismissed: Set<number> = new Set(),
): { expense: T; payback: T } | null {
  const salary = salaryKeyword.trim().toLowerCase()
  const newestFirst = [...txs].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  for (const payback of newestFirst) {
    const got = Number(payback.amount)
    if (!(got > 0) || dismissed.has(payback.id)) continue
    if (salary && (payback.merchant || "").toLowerCase().includes(salary)) continue
    const expense = newestFirst.find((tx) => {
      const spent = -Number(tx.amount)
      const gap = Date.parse(payback.date) - Date.parse(tx.date)
      if (!(spent >= 20) || gap < 0 || gap > 3 * DAY) return false
      // people: how many shares the expense holds; 1 is the last one to pay
      const people = Math.round(spent / got)
      return people >= 2 && people <= 8 && Math.abs(spent - people * got) <= 0.05 * people
    })
    if (expense) return { expense, payback }
  }
  return null
}
