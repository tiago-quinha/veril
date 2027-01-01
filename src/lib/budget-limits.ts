type BudgetRow = { category_id: number | string; amount: number | string; month: number; year: number }

/** The spending limit a category has in a cycle's month; 0 means it has none. */
export function limitFor(budgets: BudgetRow[], categoryId: number | string, month: number, year: number): number {
  const own = budgets.filter(b => String(b.category_id) === String(categoryId))
  // Without one for the month, the last one the person set still holds
  const row = own.find(b => b.month === month && b.year === year)
    ?? own.reduce<BudgetRow | undefined>((a, b) => (!a || b.year * 12 + b.month > a.year * 12 + a.month ? b : a), undefined)
  return row ? Number(row.amount) || 0 : 0
}

/** The limit that was really in force then: one set later says nothing about an earlier month. */
export function limitInForce(budgets: BudgetRow[], categoryId: number | string, month: number, year: number): number {
  const until = budgets.filter(b => b.year * 12 + b.month <= year * 12 + month)
  return limitFor(until, categoryId, month, year)
}
