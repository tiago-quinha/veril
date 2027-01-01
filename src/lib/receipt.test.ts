import { describe, expect, it } from "vitest"
import { receiptAmount, receiptGap } from "./receipt"

const item = (amount: number, selected = true) => ({ amount, selected })

describe("receiptAmount", () => {
  it("logs the printed total, not the sum of the lines the AI managed to read", () => {
    expect(receiptAmount(23.4, [item(10), item(8.4)])).toBe(23.4)
  })
  it("takes unticked lines off the printed total", () => {
    expect(receiptAmount(23.4, [item(10), item(8.4, false)])).toBe(15)
  })
  it("adds up the lines when no total was read", () => {
    expect(receiptAmount(0, [item(10), item(8.4)])).toBe(18.4)
  })
  it("never goes to zero or below when discounts exceed what is left", () => {
    expect(receiptAmount(5, [item(10, false), item(3)])).toBe(3)
  })
})

describe("receiptGap", () => {
  it("says how far the lines are from the printed total", () => {
    expect(receiptGap(23.4, [item(10), item(8.4)])).toBe(5)
    expect(receiptGap(18.4, [item(10), item(8.4)])).toBe(0)
    expect(receiptGap(0, [item(10)])).toBe(0)
  })
})
