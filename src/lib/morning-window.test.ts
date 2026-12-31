import { describe, expect, it } from "vitest"
import { isUserInMorningWindow } from "./morning-window"

describe("daily push window", () => {
  const winter = new Date("2027-01-01T07:30:00Z")
  const summer = new Date("2027-07-01T07:30:00Z")
  it("includes Portugal in winter and summer", () => {
    expect(isUserInMorningWindow("Europe/Lisbon", winter)).toBe(true)
    expect(isUserInMorningWindow("Europe/Lisbon", summer)).toBe(true)
  })
  it("excludes people for whom it is the middle of the night", () => {
    expect(isUserInMorningWindow("America/New_York", winter)).toBe(false)
  })
})
