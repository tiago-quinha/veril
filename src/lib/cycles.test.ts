import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { computeCyclesFromExpenses } from "./cycles"

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-08-15T12:00:00Z"))
})

afterEach(() => {
  vi.useRealTimers()
})

const pay = (date: string, amount: string, merchant = "Salary ACME") => ({ date: `${date}T00:00:00.000Z`, amount, merchant })

describe("computeCyclesFromExpenses", () => {
  it("starts a cycle at each paycheck, newest first", () => {
    const cycles = computeCyclesFromExpenses([pay("2026-07-25", "1600"), pay("2026-06-25", "1500"), pay("2026-07-01", "-20", "Shop")])
    expect(cycles.map((c) => [c.startDate.slice(0, 10), c.endDate?.slice(0, 10) ?? null, c.paycheckAmount])).toEqual([
      ["2026-07-25", null, 1600],
      ["2026-06-25", "2026-07-25", 1500],
      ["2026-06-01", "2026-06-25", 0],
    ])
  })

  it("adds a bonus paid within the same cycle to the paycheck", () => {
    const cycles = computeCyclesFromExpenses([pay("2026-07-01", "1500.50"), pay("2026-07-10", "250.25")])
    expect(cycles).toHaveLength(1)
    expect(cycles[0].paycheckAmount).toBe(1750.75)
  })

  it("keeps weekly paychecks apart", () => {
    const cycles = computeCyclesFromExpenses([pay("2026-08-01", "400"), pay("2026-08-08", "410")], { paycheck_frequency: "weekly" })
    expect(cycles.map((c) => c.paycheckAmount)).toEqual([410, 400])
  })

  it("uses calendar months when there is no paycheck", () => {
    const cycles = computeCyclesFromExpenses([pay("2026-07-10", "-20", "Shop")])
    expect(cycles.map((c) => [c.id, c.startDate.slice(0, 10), c.endDate?.slice(0, 10)])).toEqual([
      ["mo-2026-8", "2026-08-01", "2026-09-01"],
      ["mo-2026-7", "2026-07-01", "2026-08-01"],
    ])
  })
})
