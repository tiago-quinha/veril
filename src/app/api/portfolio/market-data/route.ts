import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient as createServerCookieClient } from "@/lib/supabase-server";
import { getAdminClient } from "@/lib/supabase-admin";
import { fetchAllUserExpenses } from "@/lib/supabase-queries";
import { convertCurrency, normalizeQuote } from "@/lib/forex";
import { getEffectiveTradingSessionDate } from "@/lib/market-hours";
import { notifyAssetSurge, notifyPortfolioNewsCatalyst } from "@/lib/server-notifications";
import { fetchAndFilterAssetCatalyst } from "@/lib/market-news";
import { isDemoUser } from "@/lib/demo";

// In-memory server cache (15-minute TTL per symbol/id)
interface CachedPrice {
  price: number;
  change24h: number;
  currency: string;
  timestamp: number;
  nativePrice?: number;
  nativeCurrency?: string;
  fxRate?: number;
  fxMove24h?: number;
}

const priceCache = new Map<string, CachedPrice>();
const userLastFetchMap = new Map<string, number>();

const CACHE_TTL_MS = 1 * 60 * 1000; // 1 minute (60 seconds)
const USER_THROTTLE_MS = 10 * 1000; // 10 seconds throttle between force refreshes

// Common crypto symbol mapping for CoinGecko IDs
const CRYPTO_COINGECKO_MAP: Record<string, string> = {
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
  ALGO: "algorand",
  USDT: "tether",
  USDC: "usd-coin",
};

async function getAuthUser(req: Request) {
  let user: any = null;
  let supabaseClient: any = null;

  const authHeader = req.headers.get("Authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7);
    supabaseClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
    );
    const { data } = await supabaseClient.auth.getUser(token);
    user = data?.user;
  }

  if (!user) {
    supabaseClient = await createServerCookieClient();
    const { data } = await supabaseClient.auth.getUser();
    user = data?.user;
  }

  return { user, supabaseClient };
}

export async function POST(req: Request) {
  try {
    const { user } = await getAuthUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = Date.now();
    const adminDb = getAdminClient();

    // Check user role for manual force refresh permissions
    const { data: profile } = await adminDb
      .from("profiles")
      .select("is_admin, role")
      .eq("id", user.id)
      .maybeSingle();

    const isAdmin = profile?.is_admin === true || profile?.role === "admin" || profile?.role === "super_admin";
    const body = await req.json().catch(() => ({}));
    const requestedForce = body?.force === true;
    const effectiveForce = requestedForce && isAdmin;

    // Check admin request throttle
    const lastUserFetch = userLastFetchMap.get(user.id) || 0;
    if (effectiveForce && now - lastUserFetch < USER_THROTTLE_MS) {
      const waitSeconds = Math.ceil((USER_THROTTLE_MS - (now - lastUserFetch)) / 1000);
      return NextResponse.json(
        { error: `Rate limit hit. Please wait ${waitSeconds} seconds before forcing another market price update.` },
        { status: 429 }
      );
    }

    if (effectiveForce) {
      userLastFetchMap.set(user.id, now);
    }

    const { data: assets, error: dbError } = await adminDb
      .from("portfolio_assets")
      .select("*")
      .eq("user_id", user.id);

    if (dbError) {
      console.error("Failed to load user portfolio assets:", dbError);
      return NextResponse.json({ error: "Database error fetching assets" }, { status: 500 });
    }

    if (!assets || assets.length === 0) {
      return NextResponse.json({ prices: {}, updatedCount: 0 });
    }

    // The demo's history is made up, so a live price would draw a jump on its last day
    if (isDemoUser(user)) {
      return NextResponse.json({ prices: {}, updatedCount: 0 });
    }

    // Filter assets that have symbols
    const validAssets = (assets || []).filter((a: any) => a.symbol && a.symbol.trim() !== "");
    const updatedPrices: Record<string, CachedPrice> = {};
    const assetsToFetchRemote: typeof validAssets = [];

    // Check cache first unless effectiveForce is set
    validAssets.forEach((asset: any) => {
      const cacheKey = `${asset.asset_type}:${asset.symbol.toUpperCase()}:${(asset.currency || "EUR").toUpperCase()}`;
      const cached = priceCache.get(cacheKey);

      if (!effectiveForce && cached && now - cached.timestamp < CACHE_TTL_MS) {
        updatedPrices[asset.id] = cached;
      } else {
        assetsToFetchRemote.push(asset);
      }
    });

    if (assetsToFetchRemote.length > 0) {
      // 1. Crypto Fetch via CoinGecko
      const cryptoAssets = assetsToFetchRemote.filter((a: any) => a.asset_type === "crypto");
      if (cryptoAssets.length > 0) {
        const coinIds = Array.from(
          new Set(
            cryptoAssets
              .map((c: any) => {
                const sym = c.symbol.toUpperCase();
                return CRYPTO_COINGECKO_MAP[sym] || c.symbol.toLowerCase();
              })
              .filter(Boolean)
          )
        );

        if (coinIds.length > 0) {
          try {
            const cgUrl = `https://api.coingecko.com/api/v3/simple/price?ids=${coinIds.join(",")}&vs_currencies=eur,usd,gbp,brl,cad,aud,jpy,chf&include_24hr_change=true`;
            const cgRes = await fetch(cgUrl, {
              headers: { "User-Agent": "Veril/1.0" },
              signal: AbortSignal.timeout(3500),
              next: { revalidate: 300 }
            });

            if (cgRes.ok) {
              const cgData = await cgRes.json();
              cryptoAssets.forEach((asset: any) => {
                const sym = asset.symbol.toUpperCase();
                const coinId = CRYPTO_COINGECKO_MAP[sym] || asset.symbol.toLowerCase();
                const coinInfo = cgData[coinId];
                if (coinInfo) {
                  const vs = (asset.currency || "EUR").toLowerCase();
                  const price = coinInfo[vs];
                  const change24h = coinInfo[`${vs}_24h_change`];

                  const priceObj: CachedPrice = {
                    price: typeof price === "number" ? price : parseFloat(price),
                    change24h: parseFloat((change24h || 0).toFixed(2)),
                    currency: asset.currency || "EUR",
                    timestamp: now,
                  };

                  const cacheKey = `crypto:${sym}:${priceObj.currency}`;
                  priceCache.set(cacheKey, priceObj);
                  updatedPrices[asset.id] = priceObj;
                }
              });
            }
          } catch (cgErr) {
            console.error("CoinGecko fetch error:", cgErr);
          }
        }
      }

      // 2. Stock / ETF Fetch via Yahoo Finance (plus fallback for any cryptos not resolved by CoinGecko)
      const failedCryptoAssets = cryptoAssets.filter((a: any) => !updatedPrices[a.id]);
      const stockAssets = [
        ...assetsToFetchRemote.filter((a: any) => a.asset_type === "stock_etf" || a.asset_type === "commodity"),
        ...failedCryptoAssets,
      ];
      if (stockAssets.length > 0) {
        await Promise.all(
          stockAssets.map(async (asset: any) => {
            const sym = asset.symbol.toUpperCase();
            try {
              const yfUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1m&range=1d&includePrePost=true`;
              const yfRes = await fetch(yfUrl, {
                headers: {
                  "User-Agent":
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                },
                signal: AbortSignal.timeout(3500),
                next: { revalidate: 60 }
              });

              if (yfRes.ok) {
                const yfData = await yfRes.json();
                const res = yfData?.chart?.result?.[0];
                const meta = res?.meta;
                const quotes = res?.indicators?.quote?.[0];
                const closes = quotes?.close || [];
                const validCloses = closes.filter((c: any) => typeof c === "number" && !isNaN(c));
                const latestTick = validCloses.length > 0 ? validCloses[validCloses.length - 1] : null;

                const rawPrice = (typeof meta?.postMarketPrice === "number" && meta.postMarketPrice > 0)
                  ? meta.postMarketPrice
                  : (typeof meta?.preMarketPrice === "number" && meta.preMarketPrice > 0)
                    ? meta.preMarketPrice
                    : (typeof latestTick === "number" && latestTick > 0)
                      ? latestTick
                      : meta?.regularMarketPrice;

                if (typeof rawPrice === "number" && rawPrice > 0) {
                  const rawPrevClose = meta?.chartPreviousClose || meta?.regularMarketPrice || rawPrice;

                  // Normalize currency to user target currency
                  const { currency: metaCurrency, price: nativePrice } = normalizeQuote(rawPrice, meta?.currency || "USD");
                  const nativePrevClose = normalizeQuote(rawPrevClose, meta?.currency || "USD").price;
                  const targetCurrency = (asset.currency || "EUR").toUpperCase();

                  const { convertedAmount: currentPrice, fxRate, fxMove24h } = await convertCurrency(nativePrice, metaCurrency, targetCurrency);
                  const { convertedAmount: prevClose } = await convertCurrency(nativePrevClose, metaCurrency, targetCurrency);

                  const change24h = prevClose > 0 ? ((currentPrice - prevClose) / prevClose) * 100 : 0;

                  const priceObj: CachedPrice = {
                    price: parseFloat(currentPrice.toFixed(6)),
                    change24h: parseFloat(change24h.toFixed(2)),
                    currency: targetCurrency,
                    timestamp: now,
                    nativePrice: parseFloat(nativePrice.toFixed(4)),
                    nativeCurrency: metaCurrency,
                    fxRate: fxRate !== undefined ? parseFloat(fxRate.toFixed(4)) : undefined,
                    fxMove24h,
                  };

                  const cacheKey = `${asset.asset_type}:${sym}:${targetCurrency}`;
                  priceCache.set(cacheKey, priceObj);
                  if (asset.asset_type === "crypto") {
                    priceCache.set(`crypto:${sym}:${priceObj.currency}`, priceObj);
                  }
                  updatedPrices[asset.id] = priceObj;
                }
              }
            } catch (yfErr) {
              console.error(`Yahoo Finance fetch error for ${sym}:`, yfErr);
            }
          })
        );
      }
    }

    // Batch update asset prices & 24h market performance in Supabase DB for persisted accuracy
    const updatePromises = Object.entries(updatedPrices).map(([assetId, data]) => {
      const existingAsset = assets.find((a: any) => a.id === assetId);
      const updatedMeta = {
        ...(existingAsset?.metadata || {}),
        change24h: data.change24h,
        native_price: data.nativePrice ?? existingAsset?.metadata?.native_price,
        native_currency: data.nativeCurrency ?? existingAsset?.metadata?.native_currency,
        fx_rate: data.fxRate ?? existingAsset?.metadata?.fx_rate,
        fx_move_24h: data.fxMove24h ?? existingAsset?.metadata?.fx_move_24h,
        last_synced_at: new Date().toISOString(),
      };

      const sym = (existingAsset?.symbol || "").trim().toUpperCase();
      if (sym && Math.abs(data.change24h) >= 3.5) {
        const qty = Number(existingAsset?.quantity) || 0;
        const holdingValuation = parseFloat((qty * data.price).toFixed(2));
        notifyAssetSurge(adminDb, user.id, sym, data.change24h, data.price, data.currency, holdingValuation).catch(console.error);

        // Check for genuine AI-verified breaking market catalysts in real time (within 75 mins)
        // Demo visitors never reach a paid model
        if (!isDemoUser(user)) fetchAndFilterAssetCatalyst(sym, existingAsset?.asset_name, 75).then((catalyst) => {
          if (catalyst && catalyst.headline) {
            notifyPortfolioNewsCatalyst(
              adminDb, 
              user.id, 
              sym, 
              catalyst.headline, 
              catalyst.summary, 
              data.change24h, 
              holdingValuation, 
              data.currency
            ).catch(console.error);
          }
        }).catch(console.error);
      }

      return adminDb
        .from("portfolio_assets")
        .update({
          current_price: data.price,
          metadata: updatedMeta,
          updated_at: new Date().toISOString(),
        })
        .eq("id", assetId)
        .eq("user_id", user.id);
    });

    await Promise.all(updatePromises);

    // Auto-update today's snapshot for accurate trajectory charting
    try {
      const [{ data: latestBalance }, { data: refreshedAssets }] = await Promise.all([
        adminDb
          .from("account_balance")
          .select("amount, date")
          .eq("user_id", user.id)
          .order("date", { ascending: false })
          .limit(1)
          .maybeSingle(),
        adminDb
          .from("portfolio_assets")
          .select("quantity, current_price, buy_price, asset_type")
          .eq("user_id", user.id),
      ]);

      let liquidCash = 0;
      if (latestBalance?.amount) {
        const baseSnap = parseFloat(latestBalance.amount) || 0;
        const snapDateStr = typeof latestBalance.date === "string"
          ? latestBalance.date.split("T")[0]
          : new Date(latestBalance.date).toISOString().split("T")[0];

        const { data: txs } = await fetchAllUserExpenses(adminDb, user.id, {
          select: "amount",
          ascending: true,
          gteDate: `${snapDateStr}T00:00:00.000Z`,
        });

        const netTx = (txs || []).reduce((sum: number, tx: any) => sum + (parseFloat(tx.amount) || 0), 0);
        liquidCash = parseFloat((baseSnap + netTx).toFixed(2));
      }

      let totalVal = 0;
      let totalCost = 0;
      const breakdown: Record<string, { valuation: number; count: number }> = {
        stock_etf: { valuation: 0, count: 0 },
        crypto: { valuation: 0, count: 0 },
        cash_equivalent: { valuation: 0, count: 0 },
        commodity: { valuation: 0, count: 0 },
        other: { valuation: 0, count: 0 },
      };

      (refreshedAssets || []).forEach((a: any) => {
        const q = Number(a.quantity) || 0;
        const cp = Number(a.current_price) || 0;
        const bp = Number(a.buy_price) || 0;
        const assetVal = q * cp;
        totalVal += assetVal;
        totalCost += q * bp;

        const type = a.asset_type || "other";
        if (!breakdown[type]) breakdown[type] = { valuation: 0, count: 0 };
        breakdown[type].valuation += assetVal;
        breakdown[type].count += 1;
      });

      const hasStocks = (refreshedAssets || []).some((a: any) => a.asset_type === "stock_etf" || a.asset_type === "commodity" || !a.asset_type);
      const snapshotDate = getEffectiveTradingSessionDate(new Date(), hasStocks);
      const currVal = parseFloat(totalVal.toFixed(2));

      // Fetch existing snapshot for effective session date to track intraday min/max range
      const { data: existingSnap } = await adminDb
        .from("portfolio_snapshots")
        .select("min_valuation, max_valuation")
        .eq("user_id", user.id)
        .eq("snapshot_date", snapshotDate)
        .maybeSingle();

      let minVal = currVal;
      let maxVal = currVal;

      if (existingSnap) {
        const prevMin = parseFloat(existingSnap.min_valuation);
        const prevMax = parseFloat(existingSnap.max_valuation);
        // Only retain prevMin/prevMax if within a reasonable intraday band (protect against persistent misinput spikes)
        if (!isNaN(prevMin) && prevMin > 0 && prevMin >= currVal * 0.85) {
          minVal = Math.min(prevMin, currVal);
        }
        if (!isNaN(prevMax) && prevMax > 0 && prevMax <= currVal * 1.15) {
          maxVal = Math.max(prevMax, currVal);
        }
      }

      // Guard: If user has assets but computed valuation is 0 or NaN, do NOT overwrite with a corrupt 0 snapshot
      if (validAssets && validAssets.length > 0 && (currVal <= 0 || isNaN(currVal))) {
        console.warn(`[MarketData] Skipping snapshot persistence for user ${user.id} because computed valuation is ${currVal} despite holding ${validAssets.length} assets.`);
      } else {
        await adminDb.from("portfolio_snapshots").upsert(
          {
            user_id: user.id,
            snapshot_date: snapshotDate,
            total_net_worth: parseFloat((liquidCash + totalVal).toFixed(2)),
            liquid_cash: parseFloat(liquidCash.toFixed(2)),
            invested_capital: parseFloat(totalCost.toFixed(2)),
            total_gain_loss: parseFloat((totalVal - totalCost).toFixed(2)),
            min_valuation: parseFloat(minVal.toFixed(2)),
            max_valuation: parseFloat(maxVal.toFixed(2)),
            closing_valuation: currVal,
            asset_breakdown: breakdown,
            created_at: new Date().toISOString(),
          },
          { onConflict: "user_id,snapshot_date" }
        );
      }
    } catch (snapErr) {
      console.warn("Snapshot auto-refresh non-fatal warning:", snapErr);
    }

    return NextResponse.json({
      prices: updatedPrices,
      updatedCount: Object.keys(updatedPrices).length,
      cachedCount: validAssets.length - assetsToFetchRemote.length,
    });
  } catch (error: any) {
    console.error("POST /api/portfolio/market-data error:", error);
    return NextResponse.json({ error: error.message || "Internal server error" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const { user } = await getAuthUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const symbolsParam = searchParams.get("symbols");
    const currency = (searchParams.get("currency") || "EUR").toUpperCase();

    const targetSymbols = symbolsParam
      ? symbolsParam.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean)
      : ["BTC", "ETH", "SOL", "AAPL", "NVDA", "SPY", "XAU"];

    const now = Date.now();
    const resultPrices: Record<
      string,
      {
        price: number;
        change24h: number;
        currency: string;
        nativePrice?: number;
        nativeCurrency?: string;
        fxRate?: number;
        fxMove24h?: number;
      }
    > = {};
    const missingCryptoSymbols: string[] = [];
    const missingStockSymbols: string[] = [];

    for (const sym of targetSymbols) {
      const isCrypto = CRYPTO_COINGECKO_MAP[sym] !== undefined;
      const cacheKey = `${isCrypto ? "crypto" : "stock_etf"}:${sym}:${currency}`;
      const cached = priceCache.get(cacheKey);

      if (cached && now - cached.timestamp < CACHE_TTL_MS) {
        resultPrices[sym] = {
          price: cached.price,
          change24h: cached.change24h,
          currency: cached.currency,
          nativePrice: cached.nativePrice,
          nativeCurrency: cached.nativeCurrency,
          fxRate: cached.fxRate,
          fxMove24h: cached.fxMove24h,
        };
      } else {
        if (isCrypto) {
          missingCryptoSymbols.push(sym);
        } else {
          missingStockSymbols.push(sym);
        }
      }
    }

    // 1. Fetch missing crypto
    if (missingCryptoSymbols.length > 0) {
      const coinIds = missingCryptoSymbols
        .map((s) => CRYPTO_COINGECKO_MAP[s])
        .filter(Boolean);

      if (coinIds.length > 0) {
        try {
          const cgUrl = `https://api.coingecko.com/api/v3/simple/price?ids=${coinIds.join(",")}&vs_currencies=eur,usd,gbp,brl,cad,aud,jpy,chf&include_24hr_change=true`;
          const cgRes = await fetch(cgUrl, {
            headers: { "User-Agent": "Veril/1.0" },
            signal: AbortSignal.timeout(3500),
            next: { revalidate: 300 },
          });

          if (cgRes.ok) {
            const cgData = await cgRes.json();
            missingCryptoSymbols.forEach((sym) => {
              const coinId = CRYPTO_COINGECKO_MAP[sym];
              const coinInfo = cgData[coinId];
              if (coinInfo) {
                const price = coinInfo[currency.toLowerCase()];
                const change24h = coinInfo[`${currency.toLowerCase()}_24h_change`];

                const priceObj: CachedPrice = {
                  price: typeof price === "number" ? price : parseFloat(price),
                  change24h: parseFloat((change24h || 0).toFixed(2)),
                  currency,
                  timestamp: now,
                };

                priceCache.set(`crypto:${sym}:${priceObj.currency}`, priceObj);
                resultPrices[sym] = {
                  price: priceObj.price,
                  change24h: priceObj.change24h,
                  currency: priceObj.currency,
                };
              }
            });
          }
        } catch (cgErr) {
          console.error("GET market-data CoinGecko fetch error:", cgErr);
        }
      }
    }

    // 2. Fetch missing stocks / commodities
    if (missingStockSymbols.length > 0) {
      await Promise.allSettled(
        missingStockSymbols.map(async (sym) => {
          try {
            const yfUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1m&range=1d&includePrePost=true`;
            const yfRes = await fetch(yfUrl, {
              headers: {
                "User-Agent":
                  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              },
              signal: AbortSignal.timeout(3500),
              next: { revalidate: 60 },
            });

            if (yfRes.ok) {
              const yfData = await yfRes.json();
              const res = yfData?.chart?.result?.[0];
              const meta = res?.meta;
              const quotes = res?.indicators?.quote?.[0];
              const closes = quotes?.close || [];
              const validCloses = closes.filter((c: any) => typeof c === "number" && !isNaN(c));
              const latestTick = validCloses.length > 0 ? validCloses[validCloses.length - 1] : null;

              const rawPrice = (typeof meta?.postMarketPrice === "number" && meta.postMarketPrice > 0)
                ? meta.postMarketPrice
                : (typeof meta?.preMarketPrice === "number" && meta.preMarketPrice > 0)
                  ? meta.preMarketPrice
                  : (typeof latestTick === "number" && latestTick > 0)
                    ? latestTick
                    : meta?.regularMarketPrice;

              if (typeof rawPrice === "number" && rawPrice > 0) {
                const rawPrevClose = meta?.chartPreviousClose || meta?.regularMarketPrice || rawPrice;

                const { currency: metaCurrency, price: nativePrice } = normalizeQuote(rawPrice, meta?.currency || "USD");
                  const nativePrevClose = normalizeQuote(rawPrevClose, meta?.currency || "USD").price;
                const targetCurrency = currency.toUpperCase();

                const { convertedAmount: currentPrice, fxRate, fxMove24h } = await convertCurrency(nativePrice, metaCurrency, targetCurrency);
                const { convertedAmount: prevClose } = await convertCurrency(nativePrevClose, metaCurrency, targetCurrency);

                const change24h = prevClose > 0 ? ((currentPrice - prevClose) / prevClose) * 100 : 0;

                const priceObj: CachedPrice = {
                  price: parseFloat(currentPrice.toFixed(6)),
                  change24h: parseFloat(change24h.toFixed(2)),
                  currency: targetCurrency,
                  timestamp: now,
                  nativePrice: parseFloat(nativePrice.toFixed(4)),
                  nativeCurrency: metaCurrency,
                  fxRate: fxRate !== undefined ? parseFloat(fxRate.toFixed(4)) : undefined,
                  fxMove24h,
                };

                priceCache.set(`stock_etf:${sym}:${priceObj.currency}`, priceObj);
                resultPrices[sym] = {
                  price: priceObj.price,
                  change24h: priceObj.change24h,
                  currency: priceObj.currency,
                  nativePrice: priceObj.nativePrice,
                  nativeCurrency: priceObj.nativeCurrency,
                  fxRate: priceObj.fxRate,
                  fxMove24h: priceObj.fxMove24h,
                };
              }
            }
          } catch (yfErr) {
            console.error(`GET market-data Yahoo Finance fetch error for ${sym}:`, yfErr);
          }
        })
      );
    }

    return NextResponse.json({ prices: resultPrices });
  } catch (error: any) {
    console.error("GET /api/portfolio/market-data error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch market data" }, { status: 500 });
  }
}

