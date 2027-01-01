import { describe, expect, it } from "vitest"
import { buildTemporalContext } from "./ai-temporal"

describe("buildTemporalContext", () => {
  it("uses the day count the dashboard shows when given one", () => {
    const ctx = buildTemporalContext({ query: "how am I doing", transactions: [], categories: [], clientDate: "2027-01-01T12:00:00Z", telemetryCycleStart: "2026-12-15", cycleDays: { elapsed: 18, total: 27, remaining: 9 } })
    expect(ctx.calendarAnchorBlock).toContain("Day 18 of 27, 9d remaining")
  })
})
