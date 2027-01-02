import { describe, expect, it } from "vitest"
import { buildTemporalContext } from "./ai-temporal"

describe("buildTemporalContext", () => {
  it("uses the day count the dashboard shows when given one", () => {
    const ctx = buildTemporalContext({ query: "how am I doing", transactions: [], categories: [], clientDate: "2027-01-01T12:00:00Z", telemetryCycleStart: "2026-12-15", cycleDays: { elapsed: 18, total: 27, remaining: 9 } })
    expect(ctx.calendarAnchorBlock).toContain("Day 18 of 27, 9d remaining")
  })
})

describe("a month of a given year", () => {
  const ask = (query: string) => buildTemporalContext({
    query, clientDate: "2027-01-02T10:00:00Z", categories: [],
    transactions: [{ id: 1, date: "2027-01-01", merchant: "Lidl", amount: -5 }, { id: 2, date: "2026-10-04", merchant: "Galp", amount: -40 }],
  })
  it("keeps the year that was asked for", () => {
    expect(ask("Quanto gastei em janeiro de 2025?").matchedWindowLabel).toContain("2025-01")
    expect(ask("Quanto gastei em janeiro de 2025?").transactionsBlock).toContain("No transactions found in Calendar Month 2025-01")
  })
  it("takes the latest one without a year", () => {
    expect(ask("Quanto gastei em janeiro?").matchedWindowLabel).toContain("2027-01")
    expect(ask("Quanto gastei em outubro?").matchedWindowLabel).toContain("2026-10")
  })
})
