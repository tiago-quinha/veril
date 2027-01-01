import { describe, expect, it } from "vitest"
import { snapshotFor } from "./balance"
import { mainBalance } from "./wallets"

const now = new Date("2027-01-10T18:00:00Z")

describe("snapshotFor", () => {
  it("makes the app show exactly what was typed, today's spending included", () => {
    const txs = [{ amount: -12.5, date: "2027-01-10T09:00:00Z" }, { amount: -100, date: "2027-01-02T09:00:00Z" }]
    const snap = snapshotFor(500, txs, now)
    expect(snap).toEqual({ date: "2027-01-10", amount: 512.5 })
    expect(mainBalance([{ amount: 900, date: "2026-12-01" }, snap], txs)).toBe(500)
  })
  it("ignores what moved on separate cards", () => {
    expect(snapshotFor(500, [{ amount: -20, date: "2027-01-10T09:00:00Z", wallet_id: "w1" }], now).amount).toBe(500)
  })
})
