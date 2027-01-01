// In-memory FX rate cache with 30-minute TTL
interface CachedFxRate {
  rate: number;
  change24h: number;
  timestamp: number;
}

const fxCache = new Map<string, CachedFxRate>();
const inFlightFx = new Map<string, Promise<{ rate: number; change24h: number }>>();
const FX_TTL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Fetch live Forex quote (rate + 24h % change) from Yahoo Finance with fallback cache.
 * Pair examples: "EURUSD=X", "GBPUSD=X", "EURGBP=X"
 */
export async function getLiveForexQuote(pair: string = "EURUSD=X"): Promise<{ rate: number; change24h: number }> {
  const normalizedPair = pair.toUpperCase().includes("=X") ? pair.toUpperCase() : `${pair.toUpperCase()}=X`;
  const cached = fxCache.get(normalizedPair);
  const now = Date.now();

  if (cached && now - cached.timestamp < FX_TTL_MS) {
    return { rate: cached.rate, change24h: cached.change24h };
  }

  // Deduplicate concurrent in-flight requests for the same currency pair
  if (inFlightFx.has(normalizedPair)) {
    return inFlightFx.get(normalizedPair)!;
  }

  const fetchPromise = (async () => {
    try {
      const res = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(normalizedPair)}?interval=1d&range=1d`,
        {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          },
          signal: AbortSignal.timeout(3500),
          next: { revalidate: 1800 },
        }
      );

      if (res.ok) {
        const data = await res.json();
        const meta = data?.chart?.result?.[0]?.meta;
        const rate = meta?.regularMarketPrice;
        const prevClose = meta?.chartPreviousClose || rate;
        if (typeof rate === "number" && rate > 0) {
          const change24h = typeof prevClose === "number" && prevClose > 0
            ? parseFloat((((rate - prevClose) / prevClose) * 100).toFixed(2))
            : 0;
          const entry: CachedFxRate = { rate, change24h, timestamp: Date.now() };
          fxCache.set(normalizedPair, entry);
          return { rate, change24h };
        }
      }
    } catch (err) {
      console.warn(`Failed to fetch live FX rate for ${normalizedPair}:`, err);
    } finally {
      inFlightFx.delete(normalizedPair);
    }

    // A rate from earlier is still a real one; an invented one is not
    if (cached) return { rate: cached.rate, change24h: cached.change24h };
    throw new Error(`No exchange rate available for ${normalizedPair}`);
  })();

  inFlightFx.set(normalizedPair, fetchPromise);
  return fetchPromise;
}

/**
 * Fetch live Forex rate from Yahoo Finance with fallback cache.
 * Pair examples: "EURUSD=X", "GBPUSD=X", "EURGBP=X"
 */
export async function getLiveForexRate(pair: string = "EURUSD=X"): Promise<number> {
  const quote = await getLiveForexQuote(pair);
  return quote.rate;
}

/** London quotes come in pence ("GBp" or "GBX"), which only differ from pounds by the capital letters. */
export function normalizeQuote(price: number, currency: string = "USD"): { price: number; currency: string } {
  if (currency === "GBp" || currency.toUpperCase() === "GBX") return { price: price / 100, currency: "GBP" };
  return { price, currency: currency.toUpperCase() };
}

/** How much the target value of one unit of the source moved, given the pair's own 24h change. */
function inverted(change24h: number): number {
  return parseFloat(((100 / (100 + change24h) - 1) * 100).toFixed(2));
}

/**
 * Convert an asset price from sourceCurrency to targetCurrency.
 * Throws when no rate is available, so callers keep the last known price instead of storing an unconverted one.
 */
export async function convertCurrency(
  amount: number,
  sourceCurrency: string = "USD",
  targetCurrency: string = "EUR"
): Promise<{ convertedAmount: number; rate: number; fxRate?: number; fxPair?: string; fxChange24h?: number; fxMove24h?: number }> {
  const { price: baseAmount, currency: normalizedSrc } = normalizeQuote(amount, sourceCurrency);
  const tgt = targetCurrency.toUpperCase();

  if (normalizedSrc === tgt) {
    return { convertedAmount: baseAmount, rate: baseAmount === amount ? 1.0 : baseAmount / amount };
  }

  if (normalizedSrc === "USD" && tgt === "EUR") {
    const quote = await getLiveForexQuote("EURUSD=X");
    return {
      convertedAmount: baseAmount / quote.rate,
      rate: 1 / quote.rate,
      fxRate: quote.rate,
      fxPair: "EUR/USD",
      fxChange24h: quote.change24h,
      fxMove24h: inverted(quote.change24h),
    };
  }

  if (normalizedSrc === "EUR" && tgt === "USD") {
    const quote = await getLiveForexQuote("EURUSD=X");
    return {
      convertedAmount: baseAmount * quote.rate,
      rate: quote.rate,
      fxRate: quote.rate,
      fxPair: "EUR/USD",
      fxChange24h: quote.change24h,
      fxMove24h: quote.change24h,
    };
  }

  if (normalizedSrc === "GBP" && tgt === "EUR") {
    const quote = await getLiveForexQuote("EURGBP=X");
    return {
      convertedAmount: baseAmount / quote.rate,
      rate: 1 / quote.rate,
      fxRate: quote.rate,
      fxPair: "EUR/GBP",
      fxChange24h: quote.change24h,
      fxMove24h: inverted(quote.change24h),
    };
  }

  if (normalizedSrc === "EUR" && tgt === "GBP") {
    const quote = await getLiveForexQuote("EURGBP=X");
    return {
      convertedAmount: baseAmount * quote.rate,
      rate: quote.rate,
      fxRate: quote.rate,
      fxPair: "EUR/GBP",
      fxChange24h: quote.change24h,
      fxMove24h: quote.change24h,
    };
  }

  if (normalizedSrc === "GBP" && tgt === "USD") {
    const quote = await getLiveForexQuote("GBPUSD=X");
    return {
      convertedAmount: baseAmount * quote.rate,
      rate: quote.rate,
      fxRate: quote.rate,
      fxPair: "GBP/USD",
      fxChange24h: quote.change24h,
      fxMove24h: quote.change24h,
    };
  }

  if (normalizedSrc === "USD" && tgt === "GBP") {
    const quote = await getLiveForexQuote("GBPUSD=X");
    return {
      convertedAmount: baseAmount / quote.rate,
      rate: 1 / quote.rate,
      fxRate: quote.rate,
      fxPair: "GBP/USD",
      fxChange24h: quote.change24h,
      fxMove24h: inverted(quote.change24h),
    };
  }

  // Universal fallback for any global currency pair (e.g. EUR/PLN, EUR/JPY, EUR/CHF, EUR/CAD, USD/JPY, etc.)
  try {
    // Try base/src pair (e.g. EURPLN=X)
    const directPair = `${tgt}${normalizedSrc}=X`;
    const directQuote = await getLiveForexQuote(directPair).catch(() => null);
    if (directQuote && directQuote.rate > 0 && directQuote.rate !== 1.0) {
      return {
        convertedAmount: baseAmount / directQuote.rate,
        rate: 1 / directQuote.rate,
        fxRate: directQuote.rate,
        fxPair: `${tgt}/${normalizedSrc}`,
        fxChange24h: directQuote.change24h,
      fxMove24h: inverted(directQuote.change24h),
      };
    }

    // Try src/base pair (e.g. PLNEUR=X)
    const inversePair = `${normalizedSrc}${tgt}=X`;
    const inverseQuote = await getLiveForexQuote(inversePair).catch(() => null);
    if (inverseQuote && inverseQuote.rate > 0 && inverseQuote.rate !== 1.0) {
      return {
        convertedAmount: baseAmount * inverseQuote.rate,
        rate: inverseQuote.rate,
        fxRate: inverseQuote.rate,
        fxPair: `${normalizedSrc}/${tgt}`,
        fxChange24h: inverseQuote.change24h,
      fxMove24h: inverseQuote.change24h,
      };
    }
  } catch (pairErr) {
    console.warn(`Universal FX lookup failed for ${normalizedSrc}->${tgt}:`, pairErr);
  }

  throw new Error(`No exchange rate available for ${normalizedSrc}/${tgt}`);
}
