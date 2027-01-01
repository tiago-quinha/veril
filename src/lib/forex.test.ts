import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// The module caches quotes, so each test loads a fresh copy.
async function loadForex() {
  vi.resetModules()
  return import("./forex")
}

function stubQuotes(quotes: Record<string, { rate: number; prevClose?: number }>) {
  const fetchMock = vi.fn(async (url: string) => {
    const pair = decodeURIComponent(url.split("/chart/")[1].split("?")[0])
    const quote = quotes[pair]
    if (!quote) return { ok: false }
    return {
      ok: true,
      json: async () => ({
        chart: { result: [{ meta: { regularMarketPrice: quote.rate, chartPreviousClose: quote.prevClose } }] },
      }),
    }
  })
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("convertCurrency", () => {
  it("leaves the amount alone when the currencies match", async () => {
    const fetchMock = stubQuotes({})
    const { convertCurrency } = await loadForex()
    expect(await convertCurrency(100, "eur", "EUR")).toEqual({ convertedAmount: 100, rate: 1 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ["USD", "EUR", 80],
    ["EUR", "USD", 125],
    ["GBP", "EUR", 200],
    ["EUR", "GBP", 50],
    ["GBP", "USD", 160],
    ["USD", "GBP", 62.5],
  ])("converts 100 %s to %s", async (from, to, expected) => {
    stubQuotes({ "EURUSD=X": { rate: 1.25 }, "EURGBP=X": { rate: 0.5 }, "GBPUSD=X": { rate: 1.6 } })
    const { convertCurrency } = await loadForex()
    expect((await convertCurrency(100, from, to)).convertedAmount).toBeCloseTo(expected, 10)
  })

  it("treats GBX as pence", async () => {
    stubQuotes({ "EURGBP=X": { rate: 0.5 } })
    const { convertCurrency } = await loadForex()
    expect((await convertCurrency(250, "GBX", "GBP")).convertedAmount).toBe(2.5)
    expect((await convertCurrency(250, "GBX", "EUR")).convertedAmount).toBe(5)
  })

  it("treats Yahoo's GBp as pence, not pounds", async () => {
    stubQuotes({ "EURGBP=X": { rate: 0.5 } })
    const { convertCurrency } = await loadForex()
    expect((await convertCurrency(250, "GBp", "EUR")).convertedAmount).toBe(5)
    expect((await convertCurrency(250, "GBp", "GBP")).convertedAmount).toBe(2.5)
    expect((await convertCurrency(2, "GBP", "EUR")).convertedAmount).toBe(4)
  })

  it("turns a pence quote into pounds before it is stored", async () => {
    const { normalizeQuote } = await loadForex()
    expect(normalizeQuote(250, "GBp")).toEqual({ price: 2.5, currency: "GBP" })
    expect(normalizeQuote(250, "GBX")).toEqual({ price: 2.5, currency: "GBP" })
    expect(normalizeQuote(3, "usd")).toEqual({ price: 3, currency: "USD" })
  })

  it("uses the direct pair for other currencies", async () => {
    stubQuotes({ "EURJPY=X": { rate: 160 } })
    const { convertCurrency } = await loadForex()
    expect((await convertCurrency(16000, "JPY", "EUR")).convertedAmount).toBeCloseTo(100, 10)
  })

  it("uses the inverse pair when the direct pair has no quote", async () => {
    stubQuotes({ "PLNEUR=X": { rate: 0.25 } })
    const { convertCurrency } = await loadForex()
    expect((await convertCurrency(100, "PLN", "EUR")).convertedAmount).toBe(25)
  })

  it("throws instead of returning an unconverted amount when there is no quote", async () => {
    stubQuotes({})
    const { convertCurrency } = await loadForex()
    await expect(convertCurrency(10000, "JPY", "EUR")).rejects.toThrow("No exchange rate available for JPY/EUR")
  })
})

describe("fxMove24h", () => {
  it("says which way the exchange rate moved the converted value", async () => {
    stubQuotes({ "EURUSD=X": { rate: 1.25, prevClose: 1 } })
    const { convertCurrency } = await loadForex()
    // The euro gained 25% on the dollar: a dollar asset is worth 20% less in euros
    expect((await convertCurrency(100, "USD", "EUR")).fxMove24h).toBe(-20)
    expect((await convertCurrency(100, "EUR", "USD")).fxMove24h).toBe(25)
  })
})

describe("getLiveForexQuote", () => {
  it("works out the 24 hour change and caches the quote", async () => {
    const fetchMock = stubQuotes({ "EURUSD=X": { rate: 1.1, prevClose: 1 } })
    const { getLiveForexQuote } = await loadForex()
    expect(await getLiveForexQuote("eurusd")).toEqual({ rate: 1.1, change24h: 10 })
    await getLiveForexQuote("EURUSD=X")
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("never makes up a rate when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline") }))
    const { getLiveForexQuote } = await loadForex()
    await expect(getLiveForexQuote("EURUSD=X")).rejects.toThrow("No exchange rate available for EURUSD=X")
  })

  it("reuses the last real quote when a later request fails", async () => {
    stubQuotes({ "EURUSD=X": { rate: 1.25 } })
    const { getLiveForexQuote } = await loadForex()
    await getLiveForexQuote("EURUSD=X")
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60 * 60 * 1000)
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline") }))
    expect((await getLiveForexQuote("EURUSD=X")).rate).toBe(1.25)
  })
})
