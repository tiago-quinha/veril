import { describe, expect, it } from "vitest"
import { formatCurrency, getCurrencySymbol, getProPrice } from "./format"

describe("formatCurrency", () => {
  it("rounds to two decimals and uses the currency symbol", () => {
    expect(formatCurrency(12.345, "USD")).toBe("$12,35")
    expect(formatCurrency(5)).toBe("€5,00")
    expect(formatCurrency(0)).toBe("€0,00")
  })

  it("puts the minus sign before the symbol", () => {
    expect(formatCurrency(-42.5, "GBP")).toBe("-£42,50")
  })

  it("accepts numeric strings, as the database returns them", () => {
    expect(formatCurrency("-19.9", "EUR")).toBe("-€19,90")
  })

  it("honours the requested number of decimals", () => {
    expect(formatCurrency(800, "JPY", 0)).toBe("¥800")
  })

  it("shows zero for a value that is not a number", () => {
    expect(formatCurrency("abc", "EUR")).toBe("€0,00")
  })
})

describe("currency lookups", () => {
  it("falls back to the code for an unknown currency", () => {
    expect(getCurrencySymbol("PLN")).toBe("PLN")
  })

  it("returns the price for a listed currency", () => {
    expect(getProPrice("BRL")).toEqual({ amount: "29.50", symbol: "R$", formatted: "R$29,50" })
  })
})
