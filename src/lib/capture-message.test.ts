import { describe, it, expect } from "vitest"
import { captureMessage } from "./capture-message"
import { setLocale } from "./i18n"

setLocale("en-GB")

describe("captureMessage", () => {
  it("says what is left on a separate card", () => {
    expect(captureMessage("€", { card: { name: "Meal card", balance: 80 } })).toBe("Meal card: €80.00 left.")
  })
  it("says what is safe to spend on the main account", () => {
    expect(captureMessage("€", { safeDaily: 38.575 })).toBe("You can spend €38.58 a day until payday.")
  })
  it("is honest when nothing is left", () => {
    expect(captureMessage("€", { safeDaily: 0 })).toBe("Nothing left to spend safely until payday.")
  })
  it("says nothing when there is no number", () => {
    expect(captureMessage("€", {})).toBeNull()
  })
})
