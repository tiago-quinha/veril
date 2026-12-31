import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { detectRecurringCadence } from "./cadence-detector"

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-08-15T12:00:00Z"))
})

afterEach(() => {
  vi.useRealTimers()
})

const monthly = (merchant: string, amounts: number[]) =>
  amounts.map((amount, i) => ({ merchant, amount: String(-amount), date: `2026-0${8 - amounts.length + i + 1}-05T00:00:00.000Z` }))

describe("detectRecurringCadence", () => {
  it("totals monthly bills per month and per year", () => {
    const result = detectRecurringCadence([...monthly("Chess Club", [30, 30, 30]), ...monthly("Piano Lessons", [45.5, 45.5, 45.5])])
    expect(result.subscriptions.map((s) => [s.merchant, s.latestAmount, s.cadence])).toEqual([
      ["PIANO LESSONS", 45.5, "monthly"],
      ["CHESS CLUB", 30, "monthly"],
    ])
    expect(result.totalMonthlyCommitment).toBe(75.5)
    expect(result.totalAnnualCommitment).toBe(906)
  })

  it("spreads an annual bill over twelve months", () => {
    const result = detectRecurringCadence([
      { merchant: "Piano Club", amount: "-120", date: "2025-08-01T00:00:00.000Z" },
      { merchant: "Piano Club", amount: "-120", date: "2026-08-01T00:00:00.000Z" },
    ])
    expect(result.subscriptions[0].cadence).toBe("annual")
    expect(result.totalMonthlyCommitment).toBe(10)
  })

  it("reports a price increase", () => {
    const result = detectRecurringCadence(monthly("Chess Club", [30, 30, 36]))
    expect(result.priceIncreases).toMatchObject([{ merchant: "CHESS CLUB", previousAmount: 30, newAmount: 36, increasePercent: 20 }])
  })

  it("ignores income, anomalies, one-off purchases and dismissed merchants", () => {
    const result = detectRecurringCadence(
      [
        ...monthly("Employer", [-1500, -1500]),
        ...monthly("Broken Boiler", [200, 200]).map((e) => ({ ...e, is_anomaly: true })),
        ...monthly("Bookshop", [15]),
        ...monthly("Chess Club", [30, 30]),
      ],
      undefined,
      undefined,
      ["Chess Club"],
    )
    expect(result.subscriptions).toEqual([])
    expect(result.totalMonthlyCommitment).toBe(0)
  })
})
