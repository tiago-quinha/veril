type BudgetRow = { category_id: number | string; amount: number | string; month: number; year: number }

/** The spending limit a category has in a cycle's month; 0 means it has none. */
export function limitFor(budgets: BudgetRow[], categoryId: number | string, month: number, year: number): number {
  const own = budgets.filter(b => String(b.category_id) === String(categoryId))
  const row = own.find(b => b.month === month && b.year === year) ?? own[0]
  return row ? Number(row.amount) || 0 : 0
}
