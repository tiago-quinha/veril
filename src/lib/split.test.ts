import { describe, it, expect } from "vitest"
import { suggestSplit } from "./split"

const dinner = { id: 1, amount: -84, merchant: "Tasca", date: "2027-01-02T21:00:00Z" }
const payback = { id: 2, amount: 21, merchant: "MB WAY Rui", date: "2027-01-03T10:00:00Z" }

describe("suggestSplit", () => {
  it("matches a payback that is a clean share of a recent expense", () => {
    expect(suggestSplit([dinner, payback], "SALARY")).toEqual({ expense: dinner, payback })
  })
  it("keeps matching after earlier paybacks shrank the expense", () => {
    expect(suggestSplit([{ ...dinner, amount: -63 }, payback], "SALARY")?.payback.id).toBe(2)
  })
  it("ignores money that is not a share of anything", () => {
    expect(suggestSplit([dinner, { ...payback, amount: 25 }], "SALARY")).toBeNull()
  })
  it("ignores the salary, small expenses, old expenses and dismissed paybacks", () => {
    expect(suggestSplit([dinner, { ...payback, merchant: "ORDENADO", amount: 42 }], "ordenado")).toBeNull()
    expect(suggestSplit([{ ...dinner, amount: -10 }, { ...payback, amount: 5 }], "SALARY")).toBeNull()
    expect(suggestSplit([{ ...dinner, date: "2026-12-20T21:00:00Z" }, payback], "SALARY")).toBeNull()
    expect(suggestSplit([dinner, payback], "SALARY", new Set([2]))).toBeNull()
  })
})
