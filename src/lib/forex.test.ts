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

  // Known bug: with no quote, the amount comes back unconverted at a rate of 1, so 10,000 yen shows as 10,000 euros.
  it.fails("does not report a foreign amount as if it were already converted", async () => {
    stubQuotes({})
    const { convertCurrency } = await loadForex()
    const result = await convertCurrency(10000, "JPY", "EUR").catch(() => null)
    expect(result?.convertedAmount).not.toBe(10000)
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

  it("falls back to a fixed rate for the main pairs when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline") }))
    const { getLiveForexQuote } = await loadForex()
    expect(await getLiveForexQuote("EURUSD=X")).toEqual({ rate: 1.08, change24h: 0 })
  })
})
