import { describe, expect, it } from "vitest"
import { computeCycleNumbers } from "./cycle-numbers"
import { computeCyclesFromExpenses } from "./cycles"

// The cases the January 2027 audit reproduced, with its own figures
const tx = (date: string, amount: number, merchant = "SHOP", extra: any = {}) => ({ id: `${date}${merchant}${amount}`, date: `${date}T12:00:00.000Z`, amount, merchant, category_id: 1, ...extra })
const numbers = (day: string, extra: any = {}) => computeCycleNumbers({
  allExpenses: [], balances: [], budgets: [], categories: [{ id: 1, name: "Casa" }], profile: { target_monthly_spend: "1200" },
  cycles: [{ id: "a", startDate: "2027-01-01T00:00:00.000Z", endDate: "2027-02-01T00:00:00.000Z", paycheckAmount: 0 }],
  cycleId: "a", today: new Date(`${day}T12:00:00.000Z`), ...extra,
} as any)

describe("a bill that is due", () => {
  const rent = ["2026-09-08", "2026-10-08", "2026-11-08", "2026-12-08"].map((d) => tx(d, -600, "RENDA DA CASA"))
  const on = (day: string, more: any[] = []) => numbers(day, { allExpenses: [...rent, ...more], balances: [{ date: "2027-01-01", amount: 1600 }] })
  it("stays set aside on its day and while it is late", () => {
    for (const day of ["2027-01-07", "2027-01-08", "2027-01-10"]) {
      const n = on(day)
      expect(n.upcomingBills.filter((b: any) => b.amount === 600), day).toHaveLength(1)
      expect(Math.round(n.projectedEndBalance), day).toBe(1000)
    }
  })
  it("is released once it is paid", () => {
    const n = on("2027-01-10", [tx("2027-01-09", -600, "RENDA DA CASA")])
    expect(n.upcomingBills).toHaveLength(0)
    expect(Math.round(n.projectedEndBalance)).toBe(1000)
  })
})

describe("cycles", () => {
  const profile = { paycheck_keyword: "ACME", paycheck_frequency: "monthly" }
  it("are not cut by a Christmas allowance or by a purchase with the same word", () => {
    const cycles = computeCyclesFromExpenses([
      tx("2026-11-30", 1500, "ACME"), tx("2026-12-15", 1500, "ACME SUBSIDIO"), tx("2026-12-20", -35, "ACME LOJA"), tx("2026-12-31", 1500, "ACME"),
    ], profile as any)
    expect(cycles.filter((c) => c.id !== "pc-0").map((c) => c.startDate.slice(0, 10))).toEqual(["2026-12-31", "2026-11-30"])
  })
  it("start with the length the person is paid at", () => {
    const first = { cycles: [{ id: "a", startDate: "2027-01-01T00:00:00.000Z", endDate: null, paycheckAmount: 250 }] }
    expect(numbers("2027-01-02", { ...first, profile: { paycheck_frequency: "weekly" } }).totalDaysInCycle).toBe(7)
    expect(numbers("2027-01-02", { ...first, profile: { paycheck_frequency: "monthly" } }).totalDaysInCycle).toBe(31)
  })
})

it("measures the pace against the limit when there is no salary", () => {
  expect(numbers("2027-01-15", { allExpenses: [tx("2027-01-05", -450)] }).velocity).toBeCloseTo(0.78, 1)
})

it("recomputes the forecast when an adjustment changes", () => {
  const spent = Array.from({ length: 14 }, (_, i) => tx(`2027-01-${String(i + 1).padStart(2, "0")}`, -20))
  const end = (multiplier: number) => numbers("2027-01-15", { allExpenses: spent, overrides: [{ id: "x", categoryId: 1, multiplier, type: "multiplier", active: true }] }).projectedEndBalance
  expect(end(0.1)).not.toBe(end(0.9))
})
