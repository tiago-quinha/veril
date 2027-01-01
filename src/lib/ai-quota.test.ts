import { describe, expect, it } from "vitest"
import { monthKey, usageThisMonth } from "./ai-quota"

const jan = new Date("2027-01-15T12:00:00Z")

describe("monthly AI quota", () => {
  it("counts only the current month", () => {
    expect(usageThisMonth({ ai_quota_usage: 40, ai_quota_month: "2027-01" }, jan)).toBe(40)
    expect(usageThisMonth({ ai_quota_usage: 100, ai_quota_month: "2026-12" }, jan)).toBe(0)
    expect(usageThisMonth({ ai_quota_usage: 100 }, jan)).toBe(0)
    expect(monthKey(jan)).toBe("2027-01")
  })
})
