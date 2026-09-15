import { generateAIContent } from "@/lib/ai-bridge";

/**
 * Real-Time AI Financial Market News & High-Impact Catalyst Engine
 * 
 * Fetches real-time market headlines for held assets and uses AI to strictly gate
 * and filter for true MAJOR market catalysts (regulatory rulings, earnings surprises,
 * exploits, leadership shifts, acquisitions, macro shocks).
 * 
 * BANS: Routine price recaps, generic market noise, and scheduled batch dumps.
 * ENFORCES: 24-Hour Rolling Window (published within the last 24 hours / 1440 mins) & AI-verified high impact (>= 7/10).
 */

function cleanHtmlAndEntities(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/<!\[CDATA\[(.*?)\]\]>/gi, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const TICKER_MAP: Record<string, string> = {
  BTC: "BTC-USD",
  ETH: "ETH-USD",
  SOL: "SOL-USD",
  ADA: "ADA-USD",
  XRP: "XRP-USD",
  DOT: "DOT-USD",
  AVAX: "AVAX-USD",
  DOGE: "DOGE-USD",
  LINK: "LINK-USD",
  POL: "POL-USD",
  MATIC: "POL-USD",
  LTC: "LTC-USD",
  NEAR: "NEAR-USD",
  UNI: "UNI-USD",
  BNB: "BNB-USD",
  SUI: "SUI-USD",
  ATOM: "ATOM-USD",
  XAU: "GC=F",
  GOLD: "GC=F",
  XAG: "SI=F",
  SILVER: "SI=F",
  WTI: "CL=F",
  OIL: "CL=F",
};

export interface MarketCatalyst {
  headline: string;
  summary: string;
  link?: string;
  publishedAt: string;
  impactScore: number;
}

/**
 * Fetch and strictly evaluate breaking news for an asset using AI over a 24-hour rolling window.
 * Returns a catalyst if the article is fresh (<= 24 hours / 1440 mins) AND AI classifies it as a major breaking catalyst.
 */
export async function fetchAndFilterAssetCatalyst(
  symbol: string,
  assetName?: string,
  maxAgeMinutes: number = 1440
): Promise<MarketCatalyst | null> {
  try {
    const cleanSym = (symbol || "").trim().toUpperCase();
    if (!cleanSym) return null;

    const queryTicker = TICKER_MAP[cleanSym] || cleanSym;
    
    // Fetch ticker-specific RSS feed + fallback tech/macro feed for AI & compute stocks
    const urlsToTry = [
      `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(queryTicker)}&region=US&lang=en-US`,
    ];

    const isTechOrAi = ["NBIS", "NVDA", "AMD", "SMCI", "PLTR", "ARM", "TSM", "GOOGL", "MSFT", "AAPL", "AMZN", "META", "AI", "QQQ"].includes(cleanSym) ||
      (assetName && (assetName.toLowerCase().includes("nebius") || assetName.toLowerCase().includes("ai") || assetName.toLowerCase().includes("tech") || assetName.toLowerCase().includes("semiconductor")));

    if (isTechOrAi) {
      urlsToTry.push(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=QQQ,NVDA,MSFT,GOOGL&region=US&lang=en-US`);
    }

    let candidates: Array<{ title: string; desc: string; link: string; pubDate: Date; ageMinutes: number }> = [];
    const now = Date.now();

    for (const url of urlsToTry) {
      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Accept: "application/rss+xml, application/xml, text/xml",
          },
          signal: AbortSignal.timeout(5000),
          cache: "no-store",
        });

        if (!res.ok) continue;

        const text = await res.text();
        if (!text || !text.includes("<item>")) continue;

        // Extract items
        const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
        let match: RegExpExecArray | null;

        while ((match = itemRegex.exec(text)) !== null) {
          const itemContent = match[1];
          const titleMatch = itemContent.match(/<title>([\s\S]*?)<\/title>/i);
          const descMatch = itemContent.match(/<description>([\s\S]*?)<\/description>/i);
          const linkMatch = itemContent.match(/<link>([\s\S]*?)<\/link>/i);
          const pubDateMatch = itemContent.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);

          const rawTitle = titleMatch ? titleMatch[1] : "";
          const rawDesc = descMatch ? descMatch[1] : "";
          const rawLink = linkMatch ? linkMatch[1] : "";
          const rawPubDate = pubDateMatch ? pubDateMatch[1] : "";

          const title = cleanHtmlAndEntities(rawTitle);
          const desc = cleanHtmlAndEntities(rawDesc);
          const link = rawLink.replace(/<!\[CDATA\[(.*?)\]\]>/gi, "$1").trim();

          if (!title) continue;

          let pubDate: Date | null = null;
          if (rawPubDate) {
            const parsed = new Date(rawPubDate);
            if (!isNaN(parsed.getTime())) {
              pubDate = parsed;
            }
          }

          if (!pubDate) continue;

          const ageMinutes = Math.max(0, (now - pubDate.getTime()) / (1000 * 60));

          // 24-Hour Freshness Gate: accept articles published within the last maxAgeMinutes (1440 mins / 24h)
          if (ageMinutes <= maxAgeMinutes) {
            candidates.push({ title, desc, link, pubDate, ageMinutes });
          }
        }
      } catch (fetchErr) {
        // Non-fatal, try next URL
      }

      if (candidates.length > 0) break;
    }

    if (candidates.length === 0) {
      return null;
    }

    // Sort by newest first
    candidates.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());
    const targetArticle = candidates[0];

    // Quick regex pre-filter to reject obvious mundane recap boilerplate before hitting AI
    const lowerTitle = targetArticle.title.toLowerCase();
    const isObviousSpamOrFluff = 
      lowerTitle.startsWith("why ") && (lowerTitle.includes("is falling") || lowerTitle.includes("is rising") || lowerTitle.includes("moved today")) ||
      lowerTitle.includes("3 reasons to buy") ||
      lowerTitle.includes("3 stocks to buy") ||
      lowerTitle.includes("top 10") ||
      lowerTitle.includes("price prediction") ||
      lowerTitle.includes("should you invest") ||
      lowerTitle.includes("zacks rank") ||
      lowerTitle.includes("motley fool");

    if (isObviousSpamOrFluff) {
      return null;
    }

    // AI Gate: Analyze if this is a true high-impact market catalyst (evaluated over the 24-hour cycle)
    const prompt = `You are an elite quantitative financial news catalyst gate for LEGER_OS.
Evaluate this 24-hour headline and summary for held position or sector: ${cleanSym} (${assetName || cleanSym}).
Published: ${Math.round(targetArticle.ageMinutes / 60)} hours ago (${Math.round(targetArticle.ageMinutes)} mins).

Headline: "${targetArticle.title}"
Summary: "${targetArticle.desc}"

TASK: Determine if this represents a MAJOR, HIGH-IMPACT MARKET CATALYST from the last 24 hours that heavily impacts the asset or sector.

RULES:
1. REJECT (isBigNews: false): Routine price recaps ("Bitcoin up 1.5%"), minor analyst price target tweaks, generic sentiment, daily market wraps, clickbait, listicles, or opinion pieces.
2. ACCEPT (isBigNews: true): Genuine high-impact market events (e.g. OpenAI/Anthropic/Nvidia executive or industry statements causing sector shifts, unexpected quarterly earnings blowout/miss, major lawsuit/SEC regulatory action, CEO/board change, protocol hack/exploit, acquisition/merger, product breakthrough, bankruptcy/delisting, central bank policy shock, megacap sovereign partnership).
3. If isBigNews is true, produce a clean, punchy, professional natural English headline (max 80 chars, NO uppercase underscore jargon, NO emojis) and a concise 1-sentence insight (max 110 chars).

OUTPUT JSON ONLY (no markdown fences, pure JSON):
{
  "isBigNews": boolean,
  "impactScore": number,
  "cleanHeadline": "string",
  "summary": "string"
}`;

    let aiResult: any = null;
    try {
      const rawAi = await generateAIContent(prompt, { jsonMode: true, modelType: "flash" });
      const cleaned = rawAi.replace(/```[a-zA-Z]*|```/g, "").trim();
      aiResult = JSON.parse(cleaned);
    } catch (aiErr) {
      return null;
    }

    if (aiResult?.isBigNews === true && typeof aiResult.impactScore === "number" && aiResult.impactScore >= 7) {
      return {
        headline: aiResult.cleanHeadline || targetArticle.title,
        summary: aiResult.summary || targetArticle.desc.slice(0, 120),
        link: targetArticle.link,
        publishedAt: targetArticle.pubDate.toISOString(),
        impactScore: aiResult.impactScore,
      };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Backward compatible headline fetcher with 24-hour window
 */
export async function fetchLiveAssetNews(symbol: string): Promise<{ headline: string; summary: string } | null> {
  const catalyst = await fetchAndFilterAssetCatalyst(symbol, undefined, 1440);
  if (catalyst) {
    return {
      headline: catalyst.headline,
      summary: catalyst.summary,
    };
  }
  return null;
}
