/** What has to be true of any statement before it is saved, whichever reader it came from. */

interface Line { date: string; amount: number; balance?: number | null }
interface Known { date: string; amount: number | string }

const DAYS = 86_400_000
const cents = (v: number | string) => Math.round(Number(v) * 100)

/**
 * Marks the lines already in the account: same amount, within three days (a card payment reaches the statement late).
 * One to one, so the second of two equal coffees is still new when only the first was recorded.
 */
export function findAlreadySaved<T extends Line>(lines: T[], saved: Known[]): Set<number> {
  const free = new Map<number, number[]>()
  for (const tx of saved) {
    const key = cents(tx.amount)
    free.set(key, [...(free.get(key) ?? []), Date.parse(tx.date)])
  }
  const found = new Set<number>()
  lines.forEach((line, i) => {
    const day = Date.parse(line.date.slice(0, 10))
    const candidates = free.get(cents(line.amount)) ?? []
    let best = -1
    candidates.forEach((time, c) => {
      const gap = Math.abs(Date.parse(new Date(time).toISOString().slice(0, 10)) - day)
      if (gap <= 3 * DAYS && (best === -1 || gap < Math.abs(Date.parse(new Date(candidates[best]).toISOString().slice(0, 10)) - day))) best = c
    })
    if (best === -1) return
    candidates.splice(best, 1)
    found.add(i)
  })
  return found
}

/** The balance a statement opens with belongs to the day of its first movement. Null when the statement shows none. */
export function openingBalance(lines: Line[], amount: number): { date: string; amount: number } | null {
  if (lines.length === 0) return null
  if (!amount && !lines.some((line) => line.balance !== null && line.balance !== undefined)) return null
  const first = lines.reduce((a, b) => (Date.parse(b.date) < Date.parse(a.date) ? b : a))
  return { date: new Date(first.date).toISOString().slice(0, 10), amount: Math.round(amount * 100) / 100 }
}
