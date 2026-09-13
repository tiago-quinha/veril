import { generateAIContent } from "@/lib/ai-bridge";

/**
 * Real-Time AI Financial Market News & High-Impact Catalyst Engine
 * 
 * Fetches real-time market headlines for held assets and uses AI to strictly gate
 * and filter for true MAJOR market catalysts (regulatory rulings, earnings surprises,
 * exploits, leadership shifts, acquisitions, macro shocks).
 * 
 * BANS: Routine price recaps, generic market noise, and scheduled batch dumps.
 * ENFORCES: Freshness (published within the last 75 mins) & AI-verified high impact (>= 7/10).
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
 * Fetch and strictly evaluate breaking news for an asset using AI.
 * Only returns a catalyst if the article is fresh (<= 75 mins) AND AI classifies it as a major breaking catalyst.
 */
export async function fetchAndFilterAssetCatalyst(
  symbol: string,
  assetName?: string,
  maxAgeMinutes: number = 75
): Promise<MarketCatalyst | null> {
  try {
    const cleanSym = (symbol || "").trim().toUpperCase();
    if (!cleanSym) return null;

    const queryTicker = TICKER_MAP[cleanSym] || cleanSym;
    const url = `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(queryTicker)}&region=US&lang=en-US`;

    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "application/rss+xml, application/xml, text/xml",
      },
      signal: AbortSignal.timeout(4500),
      cache: "no-store",
    });

    if (!res.ok) return null;

    const text = await res.text();
    if (!text || !text.includes("<item>")) return null;

    // Extract items
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;
    const candidates: Array<{ title: string; desc: string; link: string; pubDate: Date; ageMinutes: number }> = [];

    const now = Date.now();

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

      // If no valid pubDate, we cannot verify freshness -> skip
      if (!pubDate) continue;

      const ageMinutes = Math.max(0, (now - pubDate.getTime()) / (1000 * 60));

      // Freshness Gate: ONLY accept articles published within the last maxAgeMinutes (e.g. 75 mins)
      if (ageMinutes <= maxAgeMinutes) {
        candidates.push({ title, desc, link, pubDate, ageMinutes });
      }
    }

    if (candidates.length === 0) {
      // No fresh breaking articles published right now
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

    // AI Gate: Analyze if this is a true high-impact market catalyst
    const prompt = `You are an elite quantitative financial news catalyst gate for LEGER_OS.
Evaluate this fresh headline and summary for held position: ${cleanSym} (${assetName || cleanSym}).
Published: ${Math.round(targetArticle.ageMinutes)} minutes ago.

Headline: "${targetArticle.title}"
Summary: "${targetArticle.desc}"

TASK: Determine if this represents a MAJOR, HIGH-IMPACT, BREAKING MARKET CATALYST that requires an immediate real-time push alert to an investor.

RULES:
1. REJECT (isBigNews: false): Routine price recaps ("Bitcoin up 1.5%"), minor analyst price target tweaks, generic sentiment, daily market wraps, clickbait, listicles, or opinion pieces.
2. ACCEPT (isBigNews: true): ONLY genuine breaking market events (e.g. unexpected quarterly earnings blowout/miss, major lawsuit/SEC regulatory action, CEO/board change, protocol hack/exploit, acquisition/merger, product breakthrough, bankruptcy/delisting, central bank policy shock, megacap sovereign partnership).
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
      // If AI classification fails, do NOT send unverified news (prevents spam)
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
 * Backward compatible basic headline fetcher
 */
export async function fetchLiveAssetNews(symbol: string): Promise<{ headline: string; summary: string } | null> {
  const catalyst = await fetchAndFilterAssetCatalyst(symbol, undefined, 180);
  if (catalyst) {
    return {
      headline: catalyst.headline,
      summary: catalyst.summary,
    };
  }
  return null;
}
