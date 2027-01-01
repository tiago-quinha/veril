import { describe, expect, it } from "vitest"
import { computeCycleNumbers } from "./cycle-numbers"
import { widgetSummary } from "./widget-summary"

const today = new Date("2027-01-10T12:00:00Z")
const tx = (date: string, amount: number, category_id: string | null = "food") => ({
  date: `${date}T10:00:00Z`, amount, category_id, merchant: "X",
})
const numbers = (balances: any[] = [{ date: "2027-01-01T00:00:00Z", amount: 100 }]) =>
  computeCycleNumbers({
    allExpenses: [tx("2027-01-01", 1000), tx("2027-01-03", -40), tx("2027-01-09", -60, null)],
    cycles: [{ id: "pc-1", startDate: "2027-01-01T00:00:00Z", endDate: null, paycheckAmount: 1000 }],
    balances,
    budgets: [],
    categories: [{ id: "food", name: "Food" }],
    today,
  })

describe("widgetSummary", () => {
  const n = numbers()
  const s = widgetSummary(n, { currency: "€", today })

  it("carries the language chosen in the app, so the widgets can follow it", () => {
    expect(widgetSummary(n, { currency: "€", language: "en-GB", today }).language).toBe("en-GB")
    expect(s.language).toBe("pt-PT")
  })

  it("shows the same figures as the dashboard", () => {
    expect(s.safeToday).toBe(n.safeDailySpend)
    expect(s.balance).toBe(n.cycleEndBalance)
    expect(s.projectedClose).toBe(n.projectedEndBalance)
    expect(s.dailyBurn).toBe(n.dailyBurn)
    expect(s.daysLeft).toBe(n.daysRemaining)
    expect(s.pending).toBe(1)
  })

  it("draws one point per day so far, ending at today's balance", () => {
    expect(s.actual).toHaveLength(n.daysElapsed)
    expect(s.actual[0]).toBe(1100)
    expect(s.actual[s.actual.length - 1]).toBe(1000)
  })

  it("continues the forecast from today to the end of the cycle", () => {
    expect(s.forecast[0]).toBe(1000)
    expect(s.forecast).toHaveLength(n.totalDaysInCycle - n.daysElapsed + 2)
    expect(s.forecast[s.forecast.length - 1]).toBeCloseTo(n.projectedEndBalance, 2)
  })

  it("says when there is nothing to show yet", () => {
    const empty = computeCycleNumbers({
      allExpenses: [], cycles: [{ id: "default-0", startDate: "2027-01-01T00:00:00Z", endDate: null }],
      balances: [], budgets: [], categories: [], today,
    })
    expect(widgetSummary(empty, { currency: "€", today }).hasData).toBe(false)
    expect(s.hasData).toBe(true)
  })
})
