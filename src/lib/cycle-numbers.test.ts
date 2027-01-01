import { describe, expect, it } from "vitest"
import { computeCycleNumbers } from "./cycle-numbers"

const today = new Date("2027-01-10T18:00:00Z")
const cycles = [{ id: "c1", label: "now", startDate: "2026-12-15T00:00:00Z", endDate: null, paycheckAmount: 1500 }]
const food = { id: 1, name: "Food", color: "#fff" }
const fun = { id: 2, name: "Fun", color: "#000" }
const tx = (date: string, amount: number, merchant = "SHOP", extra: object = {}) => ({ id: `${merchant}-${date}-${amount}`, date, amount, merchant, category_id: 1, ...extra })
const base = { cycles, balances: [], budgets: [], categories: [food, fun], today, allExpenses: [] as any[] }

describe("computeCycleNumbers", () => {
  const limits = (...amounts: number[]) => ({
    categories: amounts.map((_, i) => ({ id: i + 1, name: `C${i + 1}` })),
    budgets: amounts.map((amount, i) => ({ category_id: i + 1, amount, month: 12, year: 2026 })),
  })

  it("adds the limits up once there are three, spent on or not", () => {
    const n = computeCycleNumbers({ ...base, ...limits(300, 100, 50), allExpenses: [tx("2027-01-02T12:00:00Z", -50)] })
    expect(n.spendLimit).toBe(450)
    expect(n.safeDailySpend).toBe(parseFloat((400 / n.daysRemaining).toFixed(2)))
  })

  it("does not take one or two limits for the whole month", () => {
    const profile = { target_monthly_spend: "1200" }
    expect(computeCycleNumbers({ ...base, ...limits(50), profile }).spendLimit).toBe(1200)
    expect(computeCycleNumbers({ ...base, ...limits(900, 600), profile }).spendLimit).toBe(1500)
    expect(computeCycleNumbers({ ...base, profile }).spendLimit).toBe(1200)
  })

  it("leaves rent and one-offs out of the daily burn", () => {
    const rent = ["2026-10-01", "2026-11-01", "2026-12-01", "2027-01-01"].map((d) => tx(`${d}T09:00:00Z`, -800, "LANDLORD RENT"))
    const daily = Array.from({ length: 26 }, (_, i) => tx(new Date(Date.UTC(2026, 11, 16 + i, 12)).toISOString(), -10, "GROCER"))
    const oneOff = tx("2027-01-05T12:00:00Z", -600, "LAPTOP", { is_anomaly: true })
    const n = computeCycleNumbers({ ...base, allExpenses: [...rent, ...daily, oneOff] })
    expect(n.dailyBurn).toBeGreaterThan(5)
    expect(n.dailyBurn).toBeLessThan(15)
  })

  it("takes money paid back off what a category spent, never below zero", () => {
    const n = computeCycleNumbers({
      ...base,
      allExpenses: [tx("2027-01-02T12:00:00Z", -100), tx("2027-01-03T12:00:00Z", 60), tx("2027-01-04T12:00:00Z", 1500, "SALARY", { category_id: 2 })],
    })
    expect(n.spendingByCategory.find((c) => c.id === 1)?.value).toBe(40)
    expect(n.spendingByCategory.find((c) => c.id === 2)?.value).toBe(0)
  })

  it("invents no burn when nothing was spent", () => {
    const n = computeCycleNumbers(base)
    expect(n.dailyBurn).toBe(0)
    expect(n.totalOut).toBe(0)
    expect(n.currentBalance).toBeNull()
  })

  it("shows the balance that was typed in, even when typed after the cycle started", () => {
    const n = computeCycleNumbers({
      ...base,
      allExpenses: [tx("2026-12-20T12:00:00Z", -100), tx("2027-01-09T12:00:00Z", -30)],
      balances: [{ amount: 500, date: "2027-01-08T10:00:00Z" }],
    })
    expect(n.cycleEndBalance).toBe(470)
    expect(n.currentBalance).toBe(470)
    expect(n.injectedStartBalance).toBe(600)
  })

  it("counts only the days gone by when the cycle's end date is still ahead", () => {
    const month = [{ id: "mo-2027-1", label: "January", startDate: "2027-01-01T00:00:00Z", endDate: "2027-02-01T00:00:00Z", paycheckAmount: 0 }]
    const n = computeCycleNumbers({ ...base, cycles: month })
    expect([n.daysElapsed, n.totalDaysInCycle, n.daysRemaining]).toEqual([10, 31, 21])
  })

  it("does not let the stub before the first salary set the cycle length", () => {
    const started = [
      { id: "pc-1", startDate: "2026-12-02T00:00:00Z", endDate: null, paycheckAmount: 1500 },
      { id: "pc-0", startDate: "2026-12-01T00:00:00Z", endDate: "2026-12-02T00:00:00Z", paycheckAmount: 0 },
    ]
    const n = computeCycleNumbers({ ...base, cycles: started, today: new Date("2026-12-12T18:00:00Z") })
    expect([n.daysElapsed, n.totalDaysInCycle]).toEqual([11, 31])
  })

  it("lets a later balance correction win over an old snapshot", () => {
    const n = computeCycleNumbers({
      ...base,
      allExpenses: [tx("2027-01-02T12:00:00Z", -100)],
      balances: [{ amount: 9999, date: "2026-12-14" }, { amount: 500, date: "2027-01-08" }],
    })
    expect(n.cycleEndBalance).toBe(500)
    expect(n.currentBalance).toBe(500)
  })

  it("sums what was spent per category", () => {
    const n = computeCycleNumbers({ ...base, allExpenses: [tx("2027-01-02T12:00:00Z", -50), tx("2027-01-03T12:00:00Z", -20, "CINEMA", { category_id: 2 })] })
    expect(n.spendingByCategory.map((c) => [c.name, c.value])).toEqual([["Food", 50], ["Fun", 20]])
    expect(n.unclassifiedCount).toBe(0)
  })
})
