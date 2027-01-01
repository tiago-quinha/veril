type Line = { amount: number; selected: boolean }

const cents = (n: number) => Math.round(n * 100) / 100
const sum = (lines: Line[]) => cents(lines.reduce((a, l) => a + l.amount, 0))

/** What was paid: the printed total, less any lines the person unticked. */
export function receiptAmount(total: number, lines: Line[]): number {
  const kept = sum(lines.filter(l => l.selected))
  if (total <= 0) return kept
  const amount = cents(total - sum(lines.filter(l => !l.selected)))
  return amount > 0 ? amount : kept
}

/** Printed total minus all lines read. Non-zero means the reading is incomplete or wrong. */
export function receiptGap(total: number, lines: Line[]): number {
  return total > 0 ? cents(total - sum(lines)) : 0
}
