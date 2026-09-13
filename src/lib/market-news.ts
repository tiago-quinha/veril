/**
 * Live Financial Market News & Catalyst Fetcher
 * Fetches real-time market headlines for held stocks, ETFs, and crypto from Yahoo Finance RSS feeds.
 */

function cleanHtmlAndEntities(raw: string): string {
  if (!raw) return ""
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
    .trim()
}

export async function fetchLiveAssetNews(symbol: string): Promise<{ headline: string; summary: string } | null> {
  try {
    const cleanSym = (symbol || "").trim().toUpperCase()
    if (!cleanSym) return null

    // Format crypto and commodity symbols to standard Yahoo Finance tickers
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
      OIL: "CL=F"
    }

    const queryTicker = TICKER_MAP[cleanSym] || cleanSym
    const url = `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(queryTicker)}&region=US&lang=en-US`

    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "application/rss+xml, application/xml, text/xml"
      },
      signal: AbortSignal.timeout(4500)
    })

    if (!res.ok) return null

    const text = await res.text()
    if (!text || !text.includes("<item>")) return null

    // Extract first <item>
    const itemMatch = text.match(/<item>([\s\S]*?)<\/item>/i)
    if (!itemMatch || !itemMatch[1]) return null

    const itemContent = itemMatch[1]
    const titleMatch = itemContent.match(/<title>([\s\S]*?)<\/title>/i)
    const descMatch = itemContent.match(/<description>([\s\S]*?)<\/description>/i)

    const rawTitle = titleMatch ? titleMatch[1] : ""
    const rawDesc = descMatch ? descMatch[1] : ""

    const headline = cleanHtmlAndEntities(rawTitle)
    let summary = cleanHtmlAndEntities(rawDesc)

    if (!headline) return null

    // Truncate summary cleanly if too long for push body
    if (summary.length > 140) {
      summary = summary.slice(0, 137) + "..."
    }

    return {
      headline,
      summary: summary || `${cleanSym} news and market catalysts updating in real time.`
    }
  } catch (err) {
    // Non-blocking fallback
    return null
  }
}
