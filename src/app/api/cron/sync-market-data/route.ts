import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/supabase-admin";
import { createClient as createServerClient } from "@/lib/supabase-server";
import { verifyDeviceWebhookToken } from "@/lib/device-auth";
import { convertCurrency, normalizeQuote } from "@/lib/forex";
import { hasMarketHoldings } from "@/lib/market-holdings";
import { 
  notifyAssetSurge, 
  notifyPortfolioATH, 
  notifyDailyPortfolioWrap,
  notifyPortfolioNewsCatalyst,
  notifyMiddayMarketPulse,
  notifyMarketOpenPulse
} from "@/lib/server-notifications";
import { getEffectiveTradingSessionDate } from "@/lib/market-hours";
import { fetchAndFilterAssetCatalyst } from "@/lib/market-news";

// CoinGecko symbol mapping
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

export const dynamic = "force-dynamic";
export const maxDuration = 60; // Allow up to 60s for full server cron batch

export async function GET(req: Request) {
  return handleSync(req);
}

export async function POST(req: Request) {
  return handleSync(req);
}

async function handleSync(req: Request) {
  const startTime = Date.now();
  try {
    const url = new URL(req.url);
    const queryUserId = url.searchParams.get("userId");
    const authHeader = req.headers.get("authorization");
    const cronSecret = process.env.CRON_SECRET;

    const adminDb = getAdminClient();

    // 1. Strict Authorization: CRON_SECRET, Supabase JWT, Session Cookie, or verified device token
    let isCronAuthorized = false;
    let authenticatedUserId: string | null = null;

    if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
      isCronAuthorized = true;
    } else if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.substring(7).trim();
      const { data: { user: jwtUser } } = await adminDb.auth.getUser(token);
      if (jwtUser) authenticatedUserId = jwtUser.id;
    }

    if (!isCronAuthorized && !authenticatedUserId && queryUserId) {
      const deviceSecret = req.headers.get("x-device-secret") || url.searchParams.get("secret");
      if (verifyDeviceWebhookToken(queryUserId, deviceSecret)) {
        authenticatedUserId = queryUserId;
      }
    }

    if (!isCronAuthorized && !authenticatedUserId) {
      try {
        const cookieClient = await createServerClient();
        const { data: { user: cookieUser } } = await cookieClient.auth.getUser();
        if (cookieUser) authenticatedUserId = cookieUser.id;
      } catch {}
    }

    if (!isCronAuthorized && !authenticatedUserId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Never allow a regular user to query another tenant's portfolio
    const userId = isCronAuthorized ? queryUserId : authenticatedUserId;

    // 2. Fetch portfolio assets (strictly scoped to userId for non-cron calls)
    let assetsQuery = adminDb
      .from("portfolio_assets")
      .select("id, user_id, symbol, asset_type, currency, quantity, buy_price");
    if (!isCronAuthorized && authenticatedUserId) {
      assetsQuery = assetsQuery.eq("user_id", authenticatedUserId);
    }
    const { data: allAssets, error: dbError } = await assetsQuery;

    if (dbError) {
      console.error("[Cron Market Sync] DB query error:", dbError);
      return NextResponse.json({ error: "Database error fetching assets" }, { status: 500 });
    }

    if (!allAssets || allAssets.length === 0) {
      return NextResponse.json({
        success: true,
        message: "No assets found to sync",
        hasPortfolio: false,
        updatedAssets: 0,
        distinctSymbols: 0,
        durationMs: Date.now() - startTime,
      });
    }

    // 3. Extract distinct unique symbols
    const validAssets = (allAssets as any[]).filter((a: any) => a.symbol && a.symbol.trim() !== "");
    const distinctStocks: string[] = Array.from(
      new Set(
        validAssets
          .filter((a: any) => a.asset_type === "stock_etf" || a.asset_type === "commodity" || !a.asset_type)
          .map((a: any) => String(a.symbol).trim().toUpperCase())
      )
    );

    const distinctCryptos: string[] = Array.from(
      new Set(
        validAssets
          .filter((a: any) => a.asset_type === "crypto")
          .map((a: any) => String(a.symbol).trim().toUpperCase())
      )
    );

    const fetchedQuotes: Record<string, { rawPrice: number; rawCurrency: string; change24h: number }> = {};

    // 4. Batch fetch Crypto from CoinGecko (1 single API request for all users)
    if (distinctCryptos.length > 0) {
      const coinIds = distinctCryptos
        .map((sym: string) => CRYPTO_COINGECKO_MAP[sym] || sym.toLowerCase())
        .filter(Boolean);

      if (coinIds.length > 0) {
        try {
          const cgUrl = `https://api.coingecko.com/api/v3/simple/price?ids=${coinIds.join(",")}&vs_currencies=eur,usd&include_24hr_change=true`;
          const cgRes = await fetch(cgUrl, {
            headers: { "User-Agent": "Veril/1.0 Server-Cron" },
            cache: "no-store",
          });

          if (cgRes.ok) {
            const cgData = await cgRes.json();
            distinctCryptos.forEach((sym: string) => {
              const coinId = CRYPTO_COINGECKO_MAP[sym] || sym.toLowerCase();
              const coinInfo = cgData[coinId];
              if (coinInfo) {
                fetchedQuotes[`crypto:${sym}`] = {
                  rawPrice: coinInfo.usd || coinInfo.eur,
                  rawCurrency: "USD",
                  change24h: parseFloat((coinInfo.usd_24h_change || 0).toFixed(2)),
                };
              }
            });
          }
        } catch (cgErr) {
          console.error("[Cron Market Sync] CoinGecko fetch failed:", cgErr);
        }
      }
    }

    // 5. Batch fetch Stocks / Commodities from Yahoo Finance (plus fallback for any crypto/derivatives not found on CoinGecko)
    const cryptosNeedingFallback = distinctCryptos.filter((sym) => !fetchedQuotes[`crypto:${sym}`]);
    const symbolsForYahoo = Array.from(new Set([...distinctStocks, ...cryptosNeedingFallback]));

    if (symbolsForYahoo.length > 0) {
      await Promise.allSettled(
        symbolsForYahoo.map(async (sym) => {
          try {
            const yfUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1m&range=1d&includePrePost=true`;
            const yfRes = await fetch(yfUrl, {
              headers: {
                "User-Agent":
                  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              },
              cache: "no-store",
            });

            if (yfRes.ok) {
              const yfData = await yfRes.json();
              const res = yfData?.chart?.result?.[0];
              const meta = res?.meta;
              const quotes = res?.indicators?.quote?.[0];
              const closes = quotes?.close || [];
              const validCloses = closes.filter((c: any) => typeof c === "number" && !isNaN(c));
              const latestTick = validCloses.length > 0 ? validCloses[validCloses.length - 1] : null;

              const currentPrice = (typeof meta?.postMarketPrice === "number" && meta.postMarketPrice > 0)
                ? meta.postMarketPrice
                : (typeof meta?.preMarketPrice === "number" && meta.preMarketPrice > 0)
                  ? meta.preMarketPrice
                  : (typeof latestTick === "number" && latestTick > 0)
                    ? latestTick
                    : meta?.regularMarketPrice;

              if (typeof currentPrice === "number" && currentPrice > 0) {
                const prevClose = meta?.chartPreviousClose || meta?.regularMarketPrice || currentPrice;
                const change24h = prevClose > 0 ? ((currentPrice - prevClose) / prevClose) * 100 : 0;

                const quoteObj = {
                  rawPrice: currentPrice,
                  rawCurrency: meta?.currency || "USD",
                  change24h: parseFloat(change24h.toFixed(2)),
                };
                fetchedQuotes[`stock_etf:${sym}`] = quoteObj;
                if (cryptosNeedingFallback.includes(sym)) {
                  fetchedQuotes[`crypto:${sym}`] = quoteObj;
                }
              }
            }
          } catch (yfErr) {
            console.error(`[Cron Market Sync] Yahoo Finance fetch failed for ${sym}:`, yfErr);
          }
        })
      );
    }

    // 6. Update all assets in DB with normalized target currency & collect surge alerts
    let updatedCount = 0;
    const nowIso = new Date().toISOString();
    const userSurgeAlertsMap = new Map<string, any[]>();
    const userNewsAlertsMap = new Map<string, any[]>();

    const updatePromises = validAssets.map(async (asset: any) => {
      const sym = String(asset.symbol).trim().toUpperCase();
      const lookupKey = asset.asset_type === "crypto" ? `crypto:${sym}` : `stock_etf:${sym}`;
      const quote = fetchedQuotes[lookupKey] || fetchedQuotes[`stock_etf:${sym}`] || fetchedQuotes[`crypto:${sym}`];

      if (!quote) return;

      const targetCurrency = (asset.currency || "EUR").toUpperCase();
      const converted = await convertCurrency(quote.rawPrice, quote.rawCurrency, targetCurrency).catch((err) => {
        console.error(`[Cron Market Sync] Keeping the last price for ${sym}:`, err);
        return null;
      });
      if (!converted) return;
      const { convertedAmount: normalizedPrice, fxRate, fxMove24h } = converted;

      const finalPrice = parseFloat(normalizedPrice.toFixed(4));

      await adminDb
        .from("portfolio_assets")
        .update({
          current_price: finalPrice,
          metadata: {
            ...(asset.metadata || {}),
            change24h: quote.change24h,
            native_price: normalizeQuote(quote.rawPrice, quote.rawCurrency).price,
            native_currency: normalizeQuote(quote.rawPrice, quote.rawCurrency).currency,
            fx_rate: fxRate !== undefined ? parseFloat(fxRate.toFixed(4)) : (asset.metadata?.fx_rate),
            fx_move_24h: fxMove24h ?? asset.metadata?.fx_move_24h,
            last_synced_at: nowIso,
            source: "server_cron",
          },
          updated_at: nowIso,
        })
        .eq("id", asset.id);

      // Trigger Asset Surge/Drop alert for significant 24h market moves (>= 3.5%, high priority >= 10%)
      if (asset.user_id && Math.abs(quote.change24h) >= 3.5) {
        const qty = Number(asset.quantity) || 0;
        const holdingValuation = parseFloat((qty * finalPrice).toFixed(2));
        try {
          const surgeRes = await notifyAssetSurge(adminDb, asset.user_id, sym, quote.change24h, finalPrice, targetCurrency, holdingValuation);
          if (surgeRes && surgeRes.title) {
            const list = userSurgeAlertsMap.get(asset.user_id) || [];
            list.push({
              id: 200 + list.length,
              symbol: sym,
              change24h: quote.change24h,
              currentPrice: finalPrice,
              holdingValuation,
              title: surgeRes.title,
              body: surgeRes.body,
              route: "/portfolio"
            });
            userSurgeAlertsMap.set(asset.user_id, list);
          }
        } catch (err) {
          console.error(`[Cron Market Sync] Asset surge alert error for ${sym}:`, err);
        }
      }

      updatedCount++;
    });

    await Promise.all(updatePromises);

    // 7. Auto-generate daily portfolio snapshots for historical charting
    const userGroups = new Map<string, any[]>();
    validAssets.forEach((a: any) => {
      const list = userGroups.get(a.user_id) || [];
      list.push(a);
      userGroups.set(a.user_id, list);
    });

    const todayDate = nowIso.split("T")[0];
    const snapshotPromises = Array.from(userGroups.entries()).map(async ([userId, _userAssets]) => {
      try {
        const [{ data: userProfile }, { data: latestBalance }, { data: refreshedAssets }] = await Promise.all([
          adminDb
            .from("profiles")
            .select("currency")
            .eq("id", userId)
            .maybeSingle(),
          adminDb
            .from("account_balance")
            .select("amount")
            .eq("user_id", userId)
            .order("date", { ascending: false })
            .limit(1)
            .maybeSingle(),
          adminDb
            .from("portfolio_assets")
            .select("quantity, current_price, buy_price, metadata, symbol, asset_name, asset_type")
            .eq("user_id", userId),
        ]);

        const currSymbol = userProfile?.currency === "USD" ? "$" : userProfile?.currency === "GBP" ? "£" : "€";

        const liquid = latestBalance?.amount || 0;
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
        const snapshotDate = getEffectiveTradingSessionDate(new Date(nowIso), hasStocks);

        const unrealizedPnL = totalVal - totalCost;
        const totalNetWorth = liquid + totalVal;
        const currVal = parseFloat(totalVal.toFixed(2));

        // Fetch existing snapshot for effective session date to track intraday min/max range
        const { data: existingSnap } = await adminDb
          .from("portfolio_snapshots")
          .select("min_valuation, max_valuation")
          .eq("user_id", userId)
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
        if (refreshedAssets && refreshedAssets.length > 0 && (currVal <= 0 || isNaN(currVal))) {
          console.warn(`[MarketSync] Skipping snapshot persistence for user ${userId} because computed valuation is ${currVal} despite holding ${refreshedAssets.length} assets.`);
          return;
        }

        // Upsert snapshot for effective trading session date matching exact schema
        await adminDb.from("portfolio_snapshots").upsert(
          {
            user_id: userId,
            snapshot_date: snapshotDate,
            total_net_worth: parseFloat(totalNetWorth.toFixed(2)),
            liquid_cash: parseFloat(liquid.toFixed(2)),
            invested_capital: parseFloat(totalCost.toFixed(2)),
            total_gain_loss: parseFloat(unrealizedPnL.toFixed(2)),
            min_valuation: parseFloat(minVal.toFixed(2)),
            max_valuation: parseFloat(maxVal.toFixed(2)),
            closing_valuation: currVal,
            asset_breakdown: breakdown,
            created_at: nowIso,
          },
          { onConflict: "user_id,snapshot_date" }
        );

        // Check for Portfolio All-Time High Milestone (based on actual closing valuations / white line)
        const { data: peakSnap } = await adminDb
          .from("portfolio_snapshots")
          .select("closing_valuation")
          .eq("user_id", userId)
          .order("closing_valuation", { ascending: false })
          .limit(2);

        if (peakSnap && peakSnap.length >= 2) {
          const secondHighest = parseFloat(peakSnap[1]?.closing_valuation || 0);
          if (currVal > secondHighest && currVal > 0) {
            notifyPortfolioATH(adminDb, userId, currVal, currSymbol).catch(console.error);
          }
        }

        // Fetch previous snapshot to compute daily day change for Daily Portfolio Wrap
        const { data: previousSnaps } = await adminDb
          .from("portfolio_snapshots")
          .select("closing_valuation, snapshot_date")
          .eq("user_id", userId)
          .lt("snapshot_date", snapshotDate)
          .order("snapshot_date", { ascending: false })
          .limit(1);

        const prevVal = previousSnaps && previousSnaps.length > 0 ? parseFloat(previousSnaps[0].closing_valuation || 0) : 0;
        let dayChangeAmount = 0;
        let dayChangePercent = 0;

        if (prevVal > 0) {
          dayChangeAmount = parseFloat((currVal - prevVal).toFixed(2));
          dayChangePercent = parseFloat((((currVal - prevVal) / prevVal) * 100).toFixed(2));
        } else {
          // Precise sum across individual 24h asset price moves
          let sum24hDelta = 0;
          (refreshedAssets || []).forEach((a: any) => {
            const q = Number(a.quantity) || 0;
            const cp = Number(a.current_price) || 0;
            const ch = Number(a.metadata?.change24h) || 0;
            if (ch !== 0) {
              const prevP = cp / (1 + ch / 100);
              sum24hDelta += (q * cp) - (q * prevP);
            }
          });
          dayChangeAmount = parseFloat(sum24hDelta.toFixed(2));
          const prevBase = currVal - dayChangeAmount;
          dayChangePercent = prevBase > 0 ? parseFloat(((dayChangeAmount / prevBase) * 100).toFixed(2)) : 0;
        }

        // Find top mover asset among user's holdings (requiring >= 0.1% move)
        let topMover: { symbol: string; change24h: number } | null = null;
        (refreshedAssets || []).forEach((a: any) => {
          const meta = a.metadata || {};
          const ch = typeof meta.change24h === "number" ? meta.change24h : 0;
          if (Math.abs(ch) >= 0.1 && (!topMover || Math.abs(ch) > Math.abs(topMover.change24h))) {
            topMover = { symbol: a.symbol || a.asset_name || "", change24h: ch };
          }
        });

        const syncType = url.searchParams.get("type") || "wrap";

        // 1. Midday Market Momentum Pulse (at 14:00-16:00 or type=midday)
        if (syncType === "midday" || (new Date().getUTCHours() >= 13 && new Date().getUTCHours() <= 16)) {
          notifyMiddayMarketPulse(
            adminDb,
            userId,
            currVal,
            dayChangeAmount,
            dayChangePercent,
            topMover,
            currSymbol
          ).catch(console.error);
        }

        // 2. Real-Time AI Breaking News Catalyst Gate (ONLY for verified fresh events <= 75 mins)
        // Skip news evaluation during scheduled evening wrap to prevent batch notification spam
        if (syncType !== "wrap") {
          const newsPromises = (refreshedAssets || [])
            .filter((a: any) => {
              const sym = (a.symbol || a.asset_name || "").toUpperCase();
              return Boolean(sym);
            })
            .slice(0, 5)
            .map(async (a: any) => {
              const sym = (a.symbol || a.asset_name || "").toUpperCase();
              const meta = a.metadata || {};
              const ch = typeof meta.change24h === "number" ? meta.change24h : 0;
              const qty = Number(a.quantity) || 0;
              const price = Number(a.current_price) || Number(a.buy_price) || 0;
              const holdingVal = qty * price;

              // AI Gate: Strictly evaluates if news was published within 24h (1440 mins) AND is a major market catalyst
              const catalyst = await fetchAndFilterAssetCatalyst(sym, a.asset_name, 1440);
              if (!catalyst || !catalyst.headline) return null;

              try {
                const newsRes = await notifyPortfolioNewsCatalyst(
                  adminDb,
                  userId,
                  sym,
                  catalyst.headline,
                  catalyst.summary,
                  ch,
                  holdingVal,
                  currSymbol === "$" ? "USD" : currSymbol === "£" ? "GBP" : "EUR"
                );

                if (newsRes && newsRes.title) {
                  const list = userNewsAlertsMap.get(userId) || [];
                  list.push({
                    id: 300 + list.length,
                    symbol: sym,
                    headline: catalyst.headline,
                    change24h: ch,
                    holdingValuation: holdingVal,
                    title: newsRes.title,
                    body: newsRes.body,
                    route: "/portfolio"
                  });
                  userNewsAlertsMap.set(userId, list);
                }
                return newsRes;
              } catch (newsErr) {
                console.error(`[Cron Market Sync] News alert error for ${sym}:`, newsErr);
                return null;
              }
            });

          await Promise.allSettled(newsPromises);
        }

        // 3. Evening Session Wrap (cooldown handled inside)
        if (syncType === "wrap" || new Date().getUTCHours() >= 19 || new Date().getUTCHours() <= 2) {
          notifyDailyPortfolioWrap(
            adminDb, 
            userId, 
            currVal, 
            dayChangeAmount, 
            dayChangePercent, 
            topMover, 
            currSymbol
          ).catch(console.error);
        }
      } catch (snapErr) {
        console.error(`[Cron Market Sync] Snapshot error for user ${userId}:`, snapErr);
      }
    });

    await Promise.all(snapshotPromises);

    const now = new Date();
    const fullDateStr = new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short" }).format(now);
    let wrapTitle = `📈 Portfolio Wrap · ${fullDateStr}`;
    let wrapSummary = "Daily market session closed · Tap to view portfolio performance.";

    let targetUserId = userId;
    if (!targetUserId && url.searchParams.get("source") === "native_android") {
      const { data: fallbackProfiles } = await adminDb
        .from("profiles")
        .select("id")
        .order("updated_at", { ascending: false })
        .limit(1);
      if (fallbackProfiles && fallbackProfiles.length > 0) {
        targetUserId = fallbackProfiles[0].id;
      }
    }

    if (targetUserId) {
      const [{ data: userProfile }, { data: userAssets }] = await Promise.all([
        adminDb
          .from("profiles")
          .select("currency")
          .eq("id", targetUserId)
          .maybeSingle(),
        adminDb
          .from("portfolio_assets")
          .select("id, symbol, asset_name, quantity, current_price, buy_price, metadata")
          .eq("user_id", targetUserId)
      ]);

      const userCurrencySymbol = userProfile?.currency === "USD" ? "$" : userProfile?.currency === "GBP" ? "£" : "€";
      let currVal = 0;
      let topMover: { symbol: string; change24h: number } | null = null;
      let calculated24hSum = 0;

      for (const a of (userAssets || [])) {
        const qty = Number(a.quantity) || 0;
        const price = Number(a.current_price) || Number(a.buy_price) || 0;
        currVal += qty * price;

        const meta = (a.metadata || {}) as any;
        const ch = typeof meta.change24h === "number" ? meta.change24h : 0;
        if (ch !== 0) {
          const prevPrice = price / (1 + ch / 100);
          calculated24hSum += (qty * price) - (qty * prevPrice);
        }
        if (Math.abs(ch) >= 0.1 && (!topMover || Math.abs(ch) > Math.abs(topMover.change24h))) {
          topMover = { symbol: (a.symbol || a.asset_name || "") as string, change24h: ch };
        }
      }

      currVal = parseFloat(currVal.toFixed(2));
      const todayDate = new Date().toISOString().slice(0, 10);
      const { data: previousSnaps } = await adminDb
        .from("portfolio_snapshots")
        .select("closing_valuation, snapshot_date")
        .eq("user_id", targetUserId)
        .lt("snapshot_date", todayDate)
        .order("snapshot_date", { ascending: false })
        .limit(1);

      const prevVal = previousSnaps && previousSnaps.length > 0 ? parseFloat(previousSnaps[0].closing_valuation || 0) : 0;
      let dayChangeAmount = 0;
      let dayChangePercent = 0;

      if (prevVal > 0) {
        dayChangeAmount = parseFloat((currVal - prevVal).toFixed(2));
        dayChangePercent = parseFloat((((currVal - prevVal) / prevVal) * 100).toFixed(2));
      } else {
        dayChangeAmount = parseFloat(calculated24hSum.toFixed(2));
        const prevBase = currVal - dayChangeAmount;
        dayChangePercent = prevBase > 0 ? parseFloat(((dayChangeAmount / prevBase) * 100).toFixed(2)) : 0;
      }

      const isGain = dayChangeAmount >= 0;
      const sign = isGain ? "+" : "-";
      const absChange = Math.abs(dayChangeAmount);
      const absPct = Math.abs(dayChangePercent);
      const emoji = isGain ? "📈" : "📉";
      wrapTitle = `${emoji} Portfolio Wrap · ${sign}${userCurrencySymbol}${absChange.toFixed(2)} (${sign}${absPct.toFixed(1)}%) · ${fullDateStr}`;
      wrapSummary = `Total valuation: ${userCurrencySymbol}${currVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`;
      if (topMover && (topMover as any).symbol) {
        const mover = topMover as { symbol: string; change24h: number };
        const moverSign = mover.change24h >= 0 ? "+" : "";
        wrapSummary += ` Top mover: ${mover.symbol.toUpperCase()} (${moverSign}${mover.change24h.toFixed(1)}%).`;
      }
      wrapSummary += ` Tap to view portfolio.`;
    }

    const userSurges = targetUserId ? (userSurgeAlertsMap.get(targetUserId) || []) : [];
    const userNews = targetUserId ? (userNewsAlertsMap.get(targetUserId) || []) : [];

    const durationMs = Date.now() - startTime;
    return NextResponse.json({
      success: true,
      message: `Server-side sync completed in ${durationMs}ms`,
      wrapTitle,
      wrapSummary,
      hasPortfolio: hasMarketHoldings(allAssets.filter((a: any) => !targetUserId || a.user_id === targetUserId)),
      surgeAlerts: userSurges,
      newsAlerts: userNews,
      updatedAssets: updatedCount,
      distinctSymbols: distinctStocks.length + distinctCryptos.length,
      usersProcessed: userGroups.size,
      durationMs,
    });
  } catch (err: any) {
    console.error("[Cron Market Sync] Unhandled fatal error:", err);
    return NextResponse.json(
      { error: err.message || "Internal server error during market sync", durationMs: Date.now() - startTime },
      { status: 500 }
    );
  }
}
