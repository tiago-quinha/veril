import { describe, it, expect } from "vitest"
import { buildCycleBriefing } from "./briefing-engine"
import { setLocale } from "./i18n"

setLocale("en-GB")

const base = {
  expenses: [], totalOut: 0, totalIn: 0, cleanTotalOut: 0,
  daysElapsed: 20, totalDaysInCycle: 30, velocity: 0,
  projectedSurplus: 0, estimatedFinalBalance: 0, effectiveTargetSpend: 1500,
  currencySymbol: "€", isCurrentCycle: true,
  startDate: new Date("2027-01-01T00:00:00Z"), today: new Date("2027-01-21T00:00:00Z"),
}

describe("safe daily spend", () => {
  it("never exceeds the money in the account", () => {
    expect(buildCycleBriefing({ ...base, availableBalance: 100 }).safeDailySpend).toBe(10)
  })
  it("sets bills aside from the balance first", () => {
    const b = buildCycleBriefing({ ...base, availableBalance: 100, upcomingBills: [{ merchant: "Rent", amount: 60, daysUntil: 2 }] })
    expect(b.safeDailySpend).toBe(4)
  })
  it("is zero when the balance is negative", () => {
    expect(buildCycleBriefing({ ...base, availableBalance: -50 }).safeDailySpend).toBe(0)
  })
  it("keeps the target limit when no balance is known", () => {
    expect(buildCycleBriefing(base).safeDailySpend).toBe(150)
  })
})
