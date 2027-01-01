import { describe, it, expect } from "vitest"
import { walletBalance, mainBalance, pendingSources, appLabel } from "./wallets"

const wallet = { id: "w1", opening_balance: 100, opening_date: "2027-01-01T00:00:00Z" }

describe("wallets", () => {
  it("adds only this card's transactions since it was opened", () => {
    expect(walletBalance(wallet, [
      { wallet_id: "w1", amount: -12.5, date: "2027-01-02T10:00:00Z" },
      { wallet_id: "w1", amount: -50, date: "2026-12-30T10:00:00Z" },
      { wallet_id: "w2", amount: -9, date: "2027-01-02T10:00:00Z" },
      { wallet_id: null, amount: -9, date: "2027-01-02T10:00:00Z" },
    ])).toBe(87.5)
  })
  it("takes the main account from the latest snapshot, ignoring other cards", () => {
    expect(mainBalance(
      [{ amount: 500, date: "2026-12-01T00:00:00Z" }, { amount: 1000, date: "2027-01-01T00:00:00Z" }],
      [{ wallet_id: null, amount: -100, date: "2027-01-02T00:00:00Z" }, { wallet_id: "w1", amount: -40, date: "2027-01-02T00:00:00Z" }],
    )).toBe(900)
  })
  it("lists banking apps that were never assigned, once each", () => {
    expect(pendingSources(
      [{ source_app: "a" }, { source_app: "b" }, { source_app: "a" }, { source_app: null }],
      [{ source_app: "b" }],
    )).toEqual(["a"])
  })
  it("names a known bank app and falls back to the package's last word", () => {
    expect(appLabel("pt.sibs.android.mbway")).toBe("MB WAY")
    expect(appLabel("com.example.mybank")).toBe("mybank")
  })
})

describe("balance of a new account", () => {
  // Regression: the balance is entered today, after the cycle already started.
  it("is the entered balance, not zero", () => {
    expect(mainBalance([{ amount: 900, date: "2027-01-20" }], [{ amount: -15, date: "2027-01-05T10:00:00Z" }])).toBe(900)
  })
})
