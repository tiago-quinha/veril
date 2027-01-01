import { describe, expect, it } from "vitest"
import { limitFor, limitInForce } from "./budget-limits"

const rows = [
  { category_id: 1, amount: "170", month: 12, year: 2026 },
  { category_id: 1, amount: "200", month: 1, year: 2027 },
  { category_id: 2, amount: 0, month: 1, year: 2027 },
  { category_id: 2, amount: 50, month: 12, year: 2026 },
]

describe("limitFor", () => {
  it("uses the limit of the cycle's month", () => {
    expect(limitFor(rows, 1, 1, 2027)).toBe(200)
  })
  it("carries the last limit into a month without one", () => {
    expect(limitFor(rows, 1, 2, 2027)).toBe(200)
  })
  it("treats a zero set for the month as no limit", () => {
    expect(limitFor(rows, 2, 1, 2027)).toBe(0)
  })
  it("is zero for a category that never had one", () => {
    expect(limitFor(rows, 3, 1, 2027)).toBe(0)
  })
})

it("gives a new limit no leftover from the month before it existed", () => {
  const fresh = [{ category_id: 1, amount: 40, month: 1, year: 2027 }]
  expect(limitInForce(fresh, 1, 12, 2026)).toBe(0)
  expect(limitInForce([...fresh, { category_id: 1, amount: 30, month: 11, year: 2026 }], 1, 12, 2026)).toBe(30)
})
