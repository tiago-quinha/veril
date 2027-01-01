import { describe, expect, it } from "vitest"
import { hasMarketHoldings } from "./market-holdings"

describe("hasMarketHoldings", () => {
  it("is false with nothing, or only cash", () => {
    expect(hasMarketHoldings(null)).toBe(false)
    expect(hasMarketHoldings([])).toBe(false)
    expect(hasMarketHoldings([{ asset_type: "cash_equivalent", symbol: null }])).toBe(false)
  })

  it("is true with a stock, coin or commodity that has a ticker", () => {
    expect(hasMarketHoldings([{ asset_type: "crypto", symbol: "BTC" }])).toBe(true)
    expect(hasMarketHoldings([{ asset_type: "stock_etf", symbol: "VUAA.DE" }])).toBe(true)
  })
})
