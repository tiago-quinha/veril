import { describe, expect, it } from "vitest"
import { readRecoveryLink } from "./recovery"

describe("readRecoveryLink", () => {
  it("reads the session carried by a reset link", () => {
    expect(readRecoveryLink("?type=recovery", "#access_token=aa&refresh_token=rr&type=recovery"))
      .toEqual({ kind: "reset", tokens: { access_token: "aa", refresh_token: "rr" } })
  })
  it("says why a used or expired link cannot be used", () => {
    expect(readRecoveryLink("?type=recovery", "#error=access_denied&error_description=Email+link+is+invalid+or+has+expired"))
      .toEqual({ kind: "reset", error: "Email link is invalid or has expired" })
  })
  it("asks for a new link when the reset page is opened without one", () => {
    expect(readRecoveryLink("?type=recovery", "")).toEqual({ kind: "reset", error: "This reset link is incomplete. Ask for a new one." })
  })
  it("leaves the sign-up confirmation alone", () => {
    expect(readRecoveryLink("", "")).toEqual({ kind: "confirmed" })
  })
})
