import { describe, expect, it } from "vitest"
import { recordAlert, wasSentRecently } from "./alert-log"

const HOUR = 3_600_000
const now = Date.parse("2027-01-02T08:00:00Z")

describe("alert log", () => {
  it("remembers an alert for 18 hours", () => {
    const saved = recordAlert(null, "budget_1_85", now)
    expect(wasSentRecently(saved, "budget_1_85", now + HOUR)).toBe(true)
    expect(wasSentRecently(saved, "budget_1_85", now + 19 * HOUR)).toBe(false)
    expect(wasSentRecently(saved, "other", now)).toBe(false)
  })
  it("keeps everything else stored beside it, and forgets old alerts", () => {
    const first = recordAlert({ quiet: true }, "old", now - 72 * HOUR)
    const saved = recordAlert(first, "new", now)
    expect(saved).toEqual({ quiet: true, last_sent: { new: now } })
  })
  it("starts clean from anything unexpected", () => {
    expect(wasSentRecently("x", "a", now)).toBe(false)
    expect(recordAlert([], "a", now)).toEqual({ last_sent: { a: now } })
  })
})
