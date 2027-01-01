import { describe, expect, it } from "vitest"
import { historyBlock, usableActions } from "./ai-answer"

describe("historyBlock", () => {
  const names = new Map([["1", "Food"], ["2", "Income"]])
  const rows = [
    { date: "2026-01-05", amount: "500", category_id: 2 },
    { date: "2026-01-09", amount: -30, category_id: 1 },
    { date: "2026-02-03", amount: -12.5, category_id: 1 },
  ]

  it("gives every month of the history with money in, out and net", () => {
    const block = historyBlock(rows, names, "€")
    expect(block).toContain("2026-01: in €500.00, out €30.00, net €470.00 | Food €30.00")
    expect(block).toContain("2026-02: in €0.00, out €12.50, net -€12.50 | Food €12.50")
  })
  it("totals the whole period", () => {
    expect(historyBlock(rows, names, "€")).toContain("2 months: in €500.00, out €42.50, net €457.50")
  })
  it("is empty without transactions", () => {
    expect(historyBlock([], names, "€")).toBe("")
  })
})

describe("usableActions", () => {
  it("drops cards that would change nothing", () => {
    expect(usableActions([
      { type: "adjust_portfolio_risk", payload: {} },
      { type: "update_targets", payload: {} },
      { type: "set_budget", payload: { categoryId: 1 } },
    ])).toBeNull()
  })
  it("keeps complete ones", () => {
    const ok = { type: "set_budget", payload: { categoryId: 1, amount: 100 } }
    expect(usableActions([ok, { type: "nope" }])).toEqual([ok])
  })
  it("accepts no actions at all", () => {
    expect(usableActions(null)).toBeNull()
  })
})
