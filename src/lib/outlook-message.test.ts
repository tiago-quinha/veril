import { describe, expect, it } from "vitest"
import { morningOutlook } from "./outlook-message"
import { setLocale } from "./i18n"

setLocale("en-GB")

const now = new Date("2027-01-01T08:30:00Z")

describe("morningOutlook", () => {
  it("shows the dashboard's projected close and safe to spend", () => {
    const m = morningOutlook({ daysElapsed: 18, projectedEndBalance: 2115.19, safeDailySpend: 47.91 }, "€", "Europe/Lisbon", now)
    expect(m.title).toBe("🌅 Morning Outlook · Day 18 of cycle · Fri, Jan 1")
    expect(m.body).toBe("Projected Close: €2,115.19 · Safe to spend: €47.91/day")
  })

  it("keeps the minus sign when short", () => {
    expect(morningOutlook({ daysElapsed: 2, projectedEndBalance: -40, safeDailySpend: 0 }, "€", "UTC", now).body)
      .toBe("Projected Close: -€40.00 · Safe to spend: €0.00/day")
  })

  it("invents no figures when there are none", () => {
    const m = morningOutlook(null, "€", "UTC", now)
    expect(m.title).toBe("🌅 Morning Outlook · Fri, Jan 1")
    expect(m.body).toBe("Open Veril to see today's figures.")
    expect(m.safeDailySpend).toBeNull()
  })
})
