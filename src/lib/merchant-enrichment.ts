import { getLocale, t as tr } from "@/lib/i18n"
/**
 * Lightweight merchant visual enrichment & human-readable display formatter.
 * Strips noisy bank/POS prefixes while preserving raw_text in the database.
 */

interface BrandRule {
  pattern: RegExp
  name: string
  domain?: string
}

const KNOWN_BRANDS: BrandRule[] = [
  // Groceries & Supermarkets (PT / EU / Global)
  { pattern: /\bpingo\s*doce\b|^pingo$/i, name: "Pingo Doce", domain: "pingodoce.pt" },
  { pattern: /\bcontinente\b|^conti$/i, name: "Continente", domain: "continente.pt" },
  { pattern: /\blidl\b/i, name: "Lidl", domain: "lidl.pt" },
  { pattern: /\bmercadona\b/i, name: "Mercadona", domain: "mercadona.pt" },
  { pattern: /\baldi\b/i, name: "Aldi", domain: "aldi.pt" },
  { pattern: /\bauchan\b/i, name: "Auchan", domain: "auchan.pt" },
  { pattern: /\bspar\b/i, name: "SPAR", domain: "spar.pt" },
  { pattern: /\bminipreco|mini\s*preco\b/i, name: "Minipreço", domain: "minipreco.pt" },
  { pattern: /\bintermarche\b/i, name: "Intermarché", domain: "intermarche.pt" },
  { pattern: /\bceleiro\b/i, name: "Celeiro", domain: "celeiro.pt" },
  { pattern: /\bcarrefour\b/i, name: "Carrefour", domain: "carrefour.com" },
  { pattern: /\bwhole\s*foods\b/i, name: "Whole Foods", domain: "wholefoodsmarket.com" },
  { pattern: /\btrader\s*joe/i, name: "Trader Joe's", domain: "traderjoes.com" },

  // Food & Coffee
  { pattern: /\buber\s*\*?\s*eats\b/i, name: "Uber Eats", domain: "ubereats.com" },
  { pattern: /\bbolt\s*food\b/i, name: "Bolt Food", domain: "bolt.eu" },
  { pattern: /\bglovo\b/i, name: "Glovo", domain: "glovoapp.com" },
  { pattern: /\bstarbucks\b/i, name: "Starbucks", domain: "starbucks.com" },
  { pattern: /\bmcdonald|\bmcdon\b|^mc$/i, name: "McDonald's", domain: "mcdonalds.com" },
  { pattern: /\bburger\s*king\b|\bbk\d{4,}/i, name: "Burger King", domain: "burgerking.pt" },
  { pattern: /\bkfc\b/i, name: "KFC", domain: "kfc.pt" },
  { pattern: /\bnando/i, name: "Nando's", domain: "nandos.com" },
  { pattern: /\bpadaria\s*portuguesa\b/i, name: "A Padaria Portuguesa", domain: "apadariaportuguesa.pt" },
  { pattern: /\bh3\b/i, name: "H3", domain: "h3.com" },
  { pattern: /\btelepizza\b/i, name: "Telepizza", domain: "telepizza.pt" },
  { pattern: /\bdomino/i, name: "Domino's", domain: "dominos.pt" },
  { pattern: /\bmonster\b/i, name: "Monster Energy", domain: "monsterenergy.com" },
  { pattern: /\bsogenave\b/i, name: "Sogenave", domain: "sogenave.pt" },

  // Mobility & Fuel
  { pattern: /\buber\b(?!\s*eats)/i, name: "Uber", domain: "uber.com" },
  { pattern: /\bbolt\b(?!\s*food)/i, name: "Bolt", domain: "bolt.eu" },
  { pattern: /\bgalp\b/i, name: "Galp", domain: "galp.com" },
  { pattern: /\brepsol\b/i, name: "Repsol", domain: "repsol.pt" },
  { pattern: /\bbp\b/i, name: "BP", domain: "bp.com" },
  { pattern: /\bprio\b/i, name: "Prio", domain: "prio.pt" },
  { pattern: /\bcepsa\b/i, name: "Cepsa", domain: "cepsa.pt" },
  { pattern: /\bvia\s*verde\b/i, name: "Via Verde", domain: "viaverde.pt" },
  { pattern: /\bcp\s*comboios|comboios\s*de\s*portugal\b/i, name: "CP Comboios", domain: "cp.pt" },
  { pattern: /\bmetro\s*(de\s*)?lisboa|metropolitano\b/i, name: "Metro de Lisboa", domain: "metrolisboa.pt" },
  { pattern: /\bcarris\b/i, name: "Carris", domain: "carris.pt" },
  { pattern: /\btap\s*air|tap\s*portugal\b/i, name: "TAP Air Portugal", domain: "flytap.com" },
  { pattern: /\bryanair\b/i, name: "Ryanair", domain: "ryanair.com" },
  { pattern: /\beasyjet\b/i, name: "easyJet", domain: "easyjet.com" },
  { pattern: /\bairbnb\b/i, name: "Airbnb", domain: "airbnb.com" },
  { pattern: /\bbooking\.com|\bbooking\b/i, name: "Booking.com", domain: "booking.com" },

  // Subscriptions, Telecom & Utilities
  { pattern: /\bspotify\b/i, name: "Spotify", domain: "spotify.com" },
  { pattern: /\bnetflix\b/i, name: "Netflix", domain: "netflix.com" },
  { pattern: /\bapple\.com\/bill|\bapple\s*services|\bicloud\b/i, name: "Apple Services", domain: "apple.com" },
  { pattern: /\bapple\b/i, name: "Apple", domain: "apple.com" },
  { pattern: /\bgoogle\s*one|\bgoogle\s*play|\bgoogle\b/i, name: "Google", domain: "google.com" },
  { pattern: /\byoutube\b/i, name: "YouTube", domain: "youtube.com" },
  { pattern: /\bdisney\b/i, name: "Disney+", domain: "disneyplus.com" },
  { pattern: /\bhbo|\bmax\.com\b/i, name: "Max", domain: "max.com" },
  { pattern: /\bopenai|\bchatgpt\b/i, name: "OpenAI", domain: "openai.com" },
  { pattern: /\banthropic|\bclaude\b/i, name: "Claude", domain: "anthropic.com" },
  { pattern: /\bcursor\b/i, name: "Cursor", domain: "cursor.com" },
  { pattern: /\bgithub\b/i, name: "GitHub", domain: "github.com" },
  { pattern: /\bvercel\b/i, name: "Vercel", domain: "vercel.com" },
  { pattern: /\bfigma\b/i, name: "Figma", domain: "figma.com" },
  { pattern: /\bnotion\b/i, name: "Notion", domain: "notion.so" },
  { pattern: /\bvodafone\b/i, name: "Vodafone", domain: "vodafone.pt" },
  { pattern: /\bmeo\b/i, name: "MEO", domain: "meo.pt" },
  { pattern: /\bnos\b/i, name: "NOS", domain: "nos.pt" },
  { pattern: /\bdigi\b/i, name: "DIGI", domain: "digi.pt" },
  { pattern: /\bedp\b/i, name: "EDP", domain: "edp.pt" },
  { pattern: /\bendesa\b/i, name: "Endesa", domain: "endesa.pt" },
  { pattern: /\biberdrola\b/i, name: "Iberdrola", domain: "iberdrola.pt" },
  { pattern: /\bepal\b/i, name: "EPAL", domain: "epal.pt" },
  { pattern: /\bfitness\s*hut\b/i, name: "Fitness Hut", domain: "fitnesshut.pt" },
  { pattern: /\bholmes\s*place\b/i, name: "Holmes Place", domain: "holmesplace.pt" },
  { pattern: /\bsolinca\b/i, name: "Solinca", domain: "solinca.pt" },
  { pattern: /\bwhoop\b/i, name: "WHOOP", domain: "whoop.com" },

  // Retail, Tech & Pharmacy
  { pattern: /\bamazon|\bamzn\b/i, name: "Amazon", domain: "amazon.es" },
  { pattern: /\bzara\b/i, name: "Zara", domain: "zara.com" },
  { pattern: /\bbershka\b/i, name: "Bershka", domain: "bershka.com" },
  { pattern: /\bpull\s*&?\s*bear\b/i, name: "Pull&Bear", domain: "pullandbear.com" },
  { pattern: /\bh&m\b/i, name: "H&M", domain: "hm.com" },
  { pattern: /\buniqlo\b/i, name: "Uniqlo", domain: "uniqlo.com" },
  { pattern: /\bnike\b/i, name: "Nike", domain: "nike.com" },
  { pattern: /\badidas\b/i, name: "Adidas", domain: "adidas.pt" },
  { pattern: /\bdecathlon\b/i, name: "Decathlon", domain: "decathlon.pt" },
  { pattern: /\bikea\b/i, name: "IKEA", domain: "ikea.com" },
  { pattern: /\bleroy\s*merlin\b/i, name: "Leroy Merlin", domain: "leroymerlin.pt" },
  { pattern: /\bworten\b/i, name: "Worten", domain: "worten.pt" },
  { pattern: /\bfnac\b/i, name: "FNAC", domain: "fnac.pt" },
  { pattern: /\bpcdiga\b/i, name: "PCDIGA", domain: "pcdiga.com" },
  { pattern: /\bwell'?s\b/i, name: "Wells", domain: "wells.pt" },
  { pattern: /\bsephora\b/i, name: "Sephora", domain: "sephora.pt" },
  { pattern: /\bprimor\b/i, name: "Primor", domain: "primor.eu" },
  { pattern: /\bnormalas\b|\bnormal\b/i, name: "Normal", domain: "normal.pt" },
  { pattern: /\bnorauto\b/i, name: "Norauto", domain: "norauto.pt" },
  { pattern: /\btiffosi\b/i, name: "Tiffosi", domain: "tiffosi.com" },
  { pattern: /\bthomann\b/i, name: "Thomann", domain: "thomann.de" },
  { pattern: /\bnote\s+guia\b|\bnote!\b/i, name: "Note!", domain: "noteonline.pt" },

  // Finance, Payments, Gaming & Entertainment
  { pattern: /\brevolut\b/i, name: "Revolut", domain: "revolut.com" },
  { pattern: /\bmb\s*way\b/i, name: "MB WAY", domain: "mbway.pt" },
  { pattern: /\beupago\b/i, name: "euPago", domain: "eupago.pt" },
  { pattern: /\bpaypal\b/i, name: "PayPal", domain: "paypal.com" },
  { pattern: /\bwise\b/i, name: "Wise", domain: "wise.com" },
  { pattern: /\bklarna\b/i, name: "Klarna", domain: "klarna.com" },
  { pattern: /\bmifinity\b/i, name: "MiFinity", domain: "mifinity.com" },
  { pattern: /\bxtb\b/i, name: "XTB", domain: "xtb.com" },
  { pattern: /\btrade\s*republic\b/i, name: "Trade Republic", domain: "traderepublic.com" },
  { pattern: /\bdegiro\b/i, name: "DEGIRO", domain: "degiro.pt" },
  { pattern: /\btrading\s*212\b/i, name: "Trading 212", domain: "trading212.com" },
  { pattern: /\bbinance\b/i, name: "Binance", domain: "binance.com" },
  { pattern: /\bkraken\b/i, name: "Kraken", domain: "kraken.com" },
  { pattern: /\bcoinbase\b/i, name: "Coinbase", domain: "coinbase.com" },
  { pattern: /\bstripe\b/i, name: "Stripe", domain: "stripe.com" },
  { pattern: /\bgeoguessr\b/i, name: "GeoGuessr", domain: "geoguessr.com" },
  { pattern: /\bpaddle\.net\b/i, name: "Paddle", domain: "paddle.com" },
  { pattern: /\bsteam(?:games)?\b/i, name: "Steam", domain: "steampowered.com" },
  { pattern: /\bsupercell\b/i, name: "Supercell", domain: "supercell.com" },
  { pattern: /\bcs\.?money\b/i, name: "CS.MONEY", domain: "cs.money" },
  { pattern: /\bplaystation|\bpsn\b/i, name: "PlayStation", domain: "playstation.com" },
  { pattern: /\bbetclic\b/i, name: "Betclic", domain: "betclic.pt" },
  { pattern: /\bbetano\b/i, name: "Betano", domain: "betano.pt" },
]

const POS_PREFIX_RE = /^(compra\s+(?:estrang\s*)?\*\d+\s*|compra\s+cart[aã]o\s*\d*\s*|compra\s+pos\s*|compra\s+|pag\.?\s*serv\.?\s*|pagamento\s+(?:de\s+)?servi[cç]os\s*|d[eé]bito\s+direc?to\s*|dd\s+|trf\.?\s*(?:mb\s*way|sepa|int|imed\.?\s*(?:de|p\/)?)?\s*|transfer[eê]ncia\s+(?:sepa|imediata|para)?\s*|lev\.?\s*atm\s*|pos\s+)/i

const SMALL_WORDS = new Set(["de", "da", "do", "dos", "das", "e", "em", "na", "no", "of", "and", "the", "for", "to", "a"])

function toTitleCase(input: string): string {
  const words = input.trim().split(/\s+/).filter(Boolean)
  return words
    .map((word, idx) => {
      // Keep short uppercase acronyms (2-3 letters like ATM, EDP, MEO, NOS, IVA, IUC, MB)
      if (/^[A-Z0-9]{2,3}$/.test(word) && !SMALL_WORDS.has(word.toLowerCase())) {
        return word
      }
      const lower = word.toLowerCase()
      if (idx > 0 && SMALL_WORDS.has(lower)) return lower
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(" ")
}

export interface EnrichedMerchant {
  displayName: string
  initials: string
  domain?: string
  faviconUrl?: string
  isKnownBrand: boolean
}

export function enrichMerchant(rawMerchant?: string | null): EnrichedMerchant {
  const raw = (rawMerchant || "").trim()
  if (!raw || raw.toUpperCase() === "UNSPECIFIED") {
    return {
      displayName: "Unspecified",
      initials: "?",
      isKnownBrand: false,
    }
  }

  for (const rule of KNOWN_BRANDS) {
    if (rule.pattern.test(raw)) {
      const initials = getInitials(rule.name)
      return {
        displayName: rule.name,
        initials,
        domain: rule.domain,
        faviconUrl: rule.domain
          ? `https://www.google.com/s2/favicons?domain=${rule.domain}&sz=64`
          : undefined,
        isKnownBrand: true,
      }
    }
  }

  // Strip noisy POS prefixes and trailing store/terminal codes
  let cleaned = raw.replace(POS_PREFIX_RE, "").trim()
  cleaned = cleaned.replace(/\s+\d{4,}$/, "").replace(/\s+PT$/i, "").trim()
  if (!cleaned) cleaned = raw

  // Convert shouting ALL CAPS strings to calm Title Case; preserve intentional mixed-case edits
  const isAllCaps = cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned)
  const displayName = isAllCaps ? toTitleCase(cleaned) : cleaned

  return {
    displayName,
    initials: getInitials(displayName),
    isKnownBrand: false,
  }
}

function getInitials(name: string): string {
  const tokens = name.replace(/[^a-zA-Z0-9\s]/g, " ").trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return "·"
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase()
  return (tokens[0][0] + tokens[1][0]).toUpperCase()
}

/**
 * Formats a date string into clean chronological day group headers (tr("Today"), tr("Yesterday"), "Mon, 14 Dec")
 */
export function formatDayGroupLabel(dateStr: string): string {
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return "Unknown Date"

  const now = new Date()
  const dayKey = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`
  const todayKey = `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}`

  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1))
  const yesterdayKey = `${yesterday.getUTCFullYear()}-${yesterday.getUTCMonth()}-${yesterday.getUTCDate()}`

  if (dayKey === todayKey) return tr("Today")
  if (dayKey === yesterdayKey) return tr("Yesterday")

  return d.toLocaleDateString(getLocale(), {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })
}

const SOURCE_LABELS: Record<string, string> = {
  NATIVE_ANDROID_LISTENER: "Android Sync",
  ANDROID_NOTIFICATION: "Android Sync",
  APPLE_PAY_SHORTCUT: "Apple Pay",
  IOS_SHORTCUT: "Apple Pay",
  "Manual UI Ingest": "Manual",
  "Statement Ingestion": "Statement",
  camera_receipt: "Receipt Scan",
  ai_assistant: "AI Assistant",
  PRIMARY_LEDGER: "Ledger",
}

/**
 * Formats internal ingestion source tags into clean natural English (no pseudo-terminal underscores).
 */
export function formatSourceLabel(rawSource?: string | null): string {
  const key = (rawSource || "").trim()
  if (!key) return "Ledger"
  if (SOURCE_LABELS[key]) return SOURCE_LABELS[key]
  const upper = key.toUpperCase()
  if (SOURCE_LABELS[upper]) return SOURCE_LABELS[upper]
  return toTitleCase(key.replace(/[_-]+/g, " "))
}
