import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { invalidateProjectionCache, runEmpiricalProjection, type ProjectionSimulationParams } from "./projection-engine"

const TODAY = new Date("2026-08-11T12:00:00Z")

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(TODAY)
  invalidateProjectionCache()
})

afterEach(() => {
  vi.useRealTimers()
})

const tx = (date: string, amount: number, merchant: string) => ({ id: `${date}-${merchant}`, date: `${date}T09:00:00.000Z`, amount: String(amount), merchant })

const project = (overrides: Partial<ProjectionSimulationParams> = {}) =>
  runEmpiricalProjection({
    pastExpenses: [],
    currentExpenses: [tx("2026-08-01", 2000, "Employer"), tx("2026-08-03", -60, "Shop"), tx("2026-08-08", -40, "Cafe")],
    currentCycle: { startDate: "2026-08-01T00:00:00.000Z", endDate: "2026-08-31T00:00:00.000Z" },
    today: TODAY,
    daysElapsed: 10,
    totalDaysInCycle: 30,
    startingBalance: 500,
    ...overrides,
  })

describe("runEmpiricalProjection", () => {
  it("uses recorded spending up to today", () => {
    const { dailySpend, dailyInflow } = project()
    expect(dailySpend.slice(0, 11)).toEqual([0, 0, 60, 60, 60, 60, 60, 100, 100, 100, 100])
    expect(dailyInflow[10]).toBe(2000)
  })

  it("ends with starting balance plus income minus spending", () => {
    const r = project()
    expect(r.projectedTotalInflow).toBe(2000)
    expect(r.projectedNetCashFlow).toBeCloseTo(2000 - r.projectedTotalSpend, 8)
    expect(r.projectedEndingBalance).toBeCloseTo(500 + r.projectedNetCashFlow, 8)
  })

  it("never projects falling total spend, and orders the three scenarios", () => {
    const r = project()
    r.dailySpend.slice(1).forEach((spend, i) => expect(spend).toBeGreaterThanOrEqual(r.dailySpend[i]))
    expect(r.projectedTotalSpend).toBeGreaterThan(100)
    expect(r.projectedEndingBalanceOptimistic).toBeGreaterThan(r.projectedEndingBalance)
    expect(r.projectedEndingBalancePessimistic).toBeLessThan(r.projectedEndingBalance)
  })

  it("adds an unpaid recurring bill once, and not when it is already paid", () => {
    const pastExpenses = ["2026-05-20", "2026-06-20", "2026-07-20"].map((d) => tx(d, -30, "Chess Club"))
    expect(project({ pastExpenses }).upcomingBills).toEqual([{ merchant: "CHESS CLUB", amount: 30, dayIndex: 19, dateStr: "2026-08-20" }])

    const currentExpenses = [tx("2026-08-10", -30, "Chess Club")]
    expect(project({ pastExpenses, currentExpenses }).upcomingBills).toEqual([])
  })

  // Known bug: the paid check compares the raw bank name ("NETFLIX.COM") with the cleaned one ("NETFLIX"),
  // so a bill that is already paid is projected a second time.
  it.fails("recognises a paid bill whose bank name differs from the cleaned name", () => {
    const pastExpenses = ["2026-05-20", "2026-06-20", "2026-07-20"].map((d) => tx(d, -12, "NETFLIX.COM"))
    const currentExpenses = [tx("2026-08-10", -12, "NETFLIX.COM")]
    expect(project({ pastExpenses, currentExpenses }).upcomingBills).toEqual([])
  })

  it("leaves anomalies out of the daily rate but counts them as spent", () => {
    const base = project()
    const repair = { ...tx("2026-08-05", -900, "Car Repair"), is_anomaly: true }
    const r = project({ currentExpenses: [tx("2026-08-01", 2000, "Employer"), tx("2026-08-03", -60, "Shop"), tx("2026-08-08", -40, "Cafe"), repair] })
    expect(r.blendedDailyBurn).toBeCloseTo(base.blendedDailyBurn, 8)
    expect(r.projectedTotalSpend).toBeCloseTo(base.projectedTotalSpend + 900, 8)
  })
})
