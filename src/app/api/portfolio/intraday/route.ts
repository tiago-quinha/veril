import { NextResponse } from "next/server";
import { createClient as createServerCookieClient } from "@/lib/supabase-server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getAdminClient } from "@/lib/supabase-admin";
import { getLiveForexRate } from "@/lib/forex";

interface CandlePoint {
  time: number; // Unix timestamp in ms
  price: number;
}

interface CachedCandles {
  timestamp: number;
  candles: CandlePoint[];
  currency: string;
}

// In-memory server-side candle cache (5-minute TTL per symbol)
const candleCache = new Map<string, CachedCandles>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

async function getAuthUser(req: Request) {
  let user: any = null;
  const authHeader = req.headers.get("Authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7);
    const supabaseClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
    );
    const { data } = await supabaseClient.auth.getUser(token);
    user = data?.user;
  }

  if (!user) {
    const supabaseClient = await createServerCookieClient();
    const { data } = await supabaseClient.auth.getUser();
    user = data?.user;
  }

  return user;
}

// Fetch 5-minute candles for the last 24h via Yahoo Finance with Pre/Post market
async function fetchYahoo5mCandles(symbol: string): Promise<{ candles: CandlePoint[]; currency: string }> {
  const sym = symbol.toUpperCase().trim();
  const yfUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=5m&range=1d&includePrePost=true`;
  
  const res = await fetch(yfUrl, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
    next: { revalidate: 300 }
  });

  if (!res.ok) {
    throw new Error(`Yahoo Finance failed with status ${res.status}`);
  }

  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) return { candles: [], currency: "USD" };

  const meta = result.meta;
  const rawCurrency = (meta?.currency || "USD").toUpperCase();
  const timestamps = result.timestamp || [];
  const quotes = result.indicators?.quote?.[0];
  const closes = quotes?.close || [];

  const points: CandlePoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const t = timestamps[i] * 1000; // to ms
    const p = closes[i];
    if (typeof p === "number" && !isNaN(p) && p > 0) {
      points.push({ time: t, price: p });
    }
  }

  return { candles: points, currency: rawCurrency };
}

// Fetch 5-minute candles for crypto via CoinGecko or fallback to Yahoo
async function fetchCrypto5mCandles(symbol: string): Promise<{ candles: CandlePoint[]; currency: string }> {
  const sym = symbol.toUpperCase().trim();
  
  // Try Yahoo Finance crypto ticker first (e.g. BTC-USD, ETH-USD)
  try {
    const yfCryptoSym = sym.includes("-") ? sym : `${sym}-USD`;
    const yfRes = await fetchYahoo5mCandles(yfCryptoSym);
    if (yfRes.candles.length > 0) {
      return yfRes;
    }
  } catch {}

  // Fallback to CoinGecko
  const COINGECKO_MAP: Record<string, string> = {
    BTC: "bitcoin",
    ETH: "ethereum",
    SOL: "solana",
    ADA: "cardano",
    XRP: "ripple",
    DOT: "polkadot",
    AVAX: "avalanche-2",
    DOGE: "dogecoin",
    LINK: "chainlink",
    MATIC: "matic-network",
    POL: "matic-network",
    SHIB: "shiba-inu",
    LTC: "litecoin",
    UNI: "uniswap",
    ATOM: "cosmos",
    NEAR: "near",
  };

  const coinId = COINGECKO_MAP[sym] || sym.toLowerCase();
  const cgUrl = `https://api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=usd&days=1`;
  const res = await fetch(cgUrl, {
    headers: { "User-Agent": "LEGER_OS/1.0" },
    next: { revalidate: 300 }
  });

  if (!res.ok) {
    throw new Error(`CoinGecko failed with status ${res.status}`);
  }

  const data = await res.json();
  const rawPrices = data?.prices || [];
  const points: CandlePoint[] = rawPrices.map(([t, p]: [number, number]) => ({
    time: t,
    price: p,
  }));

  return { candles: points, currency: "USD" };
}

export async function GET(req: Request) {
  try {
    const user = await getAuthUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const adminDb = getAdminClient();
    const { data: profile } = await adminDb
      .from("profiles")
      .select("preferred_currency")
      .eq("id", user.id)
      .maybeSingle();

    const targetCurrency = (profile?.preferred_currency?.includes("USD") || profile?.preferred_currency?.includes("$")) ? "USD" : "EUR";

    const { data: assets, error: dbError } = await adminDb
      .from("portfolio_assets")
      .select("*")
      .eq("user_id", user.id);

    if (dbError) {
      return NextResponse.json({ error: "Database error fetching assets" }, { status: 500 });
    }

    if (!assets || assets.length === 0) {
      return NextResponse.json({ success: true, intradayTicks: [], totalValuation: 0 });
    }

    const now = Date.now();
    const assetCandlesMap = new Map<string, CandlePoint[]>();
    const eurUsdRate = await getLiveForexRate("EURUSD=X");

    // 1. Fetch candles for each asset (leveraging 5-minute server cache)
    await Promise.all(
      assets.map(async (asset: any) => {
        if (!asset.symbol || !asset.symbol.trim()) {
          // Fixed price / manual asset: create flat candles
          const p = Number(asset.current_price) || Number(asset.buy_price) || 0;
          const flatPoints: CandlePoint[] = [];
          for (let m = 288; m >= 0; m -= 5) {
            flatPoints.push({ time: now - m * 60 * 1000, price: p });
          }
          assetCandlesMap.set(asset.id, flatPoints);
          return;
        }

        const sym = asset.symbol.toUpperCase().trim();
        const cacheKey = `${asset.asset_type}:${sym}`;
        const cached = candleCache.get(cacheKey);

        let points: CandlePoint[] = [];
        let quoteCurrency = (asset.currency || "USD").toUpperCase();

        if (cached && now - cached.timestamp < CACHE_TTL_MS) {
          points = cached.candles;
          quoteCurrency = cached.currency;
        } else {
          try {
            if (asset.asset_type === "crypto") {
              const res = await fetchCrypto5mCandles(sym);
              points = res.candles;
              quoteCurrency = res.currency;
            } else {
              const res = await fetchYahoo5mCandles(sym);
              points = res.candles;
              quoteCurrency = res.currency;
            }

            if (points.length > 0) {
              candleCache.set(cacheKey, {
                timestamp: now,
                candles: points,
                currency: quoteCurrency,
              });
            }
          } catch (err) {
            console.warn(`Failed to fetch intraday candles for ${sym}:`, err);
            // Fallback: flat points using latest stored current_price
            const p = Number(asset.current_price) || Number(asset.buy_price) || 0;
            for (let m = 288; m >= 0; m -= 5) {
              points.push({ time: now - m * 60 * 1000, price: p });
            }
          }
        }

        // Normalize points to profile currency
        const normalizedPoints = points.map((pt) => {
          let convertedPrice = pt.price;
          if (quoteCurrency === "USD" && targetCurrency === "EUR") {
            convertedPrice = eurUsdRate > 0 ? pt.price / eurUsdRate : pt.price;
          } else if (quoteCurrency === "EUR" && targetCurrency === "USD") {
            convertedPrice = eurUsdRate > 0 ? pt.price * eurUsdRate : pt.price;
          }
          return {
            time: pt.time,
            price: convertedPrice,
          };
        });

        assetCandlesMap.set(asset.id, normalizedPoints);
      })
    );

    // 2. Aggregate unified timestamp series across all assets
    const allTimestamps = new Set<number>();
    assetCandlesMap.forEach((pts) => {
      pts.forEach((p) => allTimestamps.add(p.time));
    });

    const sortedTimestamps = Array.from(allTimestamps).sort((a, b) => a - b);
    if (sortedTimestamps.length === 0) {
      return NextResponse.json({ success: true, intradayTicks: [] });
    }

    // Helper: find nearest candle price for an asset at or before timestamp T
    const getPriceAtTime = (pts: CandlePoint[], targetTime: number, defaultPrice: number): number => {
      if (!pts || pts.length === 0) return defaultPrice;
      let closest = pts[0].price;
      for (let i = 0; i < pts.length; i++) {
        if (pts[i].time <= targetTime) {
          closest = pts[i].price;
        } else {
          break;
        }
      }
      return closest;
    };

    const totalInvested = assets.reduce(
      (sum: number, a: any) => sum + (Number(a.quantity) || 0) * (Number(a.buy_price) || 0),
      0
    );

    // 3. Build unified tick items
    const intradayTicks = sortedTimestamps.map((t) => {
      const d = new Date(t);
      const timeLabel = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      const dateStr = d.toISOString();

      let totalValuation = 0;
      const perAsset: Record<string, number> = {};

      assets.forEach((a: any) => {
        const qty = Number(a.quantity) || 0;
        const pts = assetCandlesMap.get(a.id) || [];
        const fallbackPrice = Number(a.current_price) || Number(a.buy_price) || 0;
        const p = getPriceAtTime(pts, t, fallbackPrice);
        const assetVal = parseFloat((qty * p).toFixed(2));
        perAsset[`asset_${a.id}`] = assetVal;
        totalValuation += assetVal;
      });

      totalValuation = parseFloat(totalValuation.toFixed(2));
      const gainLoss = parseFloat((totalValuation - totalInvested).toFixed(2));

      return {
        timestamp: t,
        date: dateStr,
        dateLabel: timeLabel,
        valuation: totalValuation,
        actualValuation: totalValuation,
        minValuation: totalValuation,
        maxValuation: totalValuation,
        closingValuation: totalValuation,
        projectionValuation: null,
        invested: parseFloat(totalInvested.toFixed(2)),
        gainLoss,
        dayReturn: 0,
        dayReturnPct: 0,
        ...perAsset,
      };
    });

    // Compute tick-to-tick return deltas
    for (let i = 1; i < intradayTicks.length; i++) {
      const prevVal = intradayTicks[i - 1].valuation;
      const currVal = intradayTicks[i].valuation;
      intradayTicks[i].dayReturn = parseFloat((currVal - prevVal).toFixed(2));
      intradayTicks[i].dayReturnPct = prevVal > 0 ? parseFloat((((currVal - prevVal) / prevVal) * 100).toFixed(2)) : 0;
    }

    return NextResponse.json({
      success: true,
      intradayTicks,
      totalValuation: intradayTicks[intradayTicks.length - 1]?.valuation || 0,
      currency: targetCurrency,
      fetchedAt: now,
    });
  } catch (error: any) {
    console.error("Intraday market data handler error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch intraday data" }, { status: 500 });
  }
}
