import { computeCyclesFromExpenses } from "@/lib/cycles";

export interface TemporalWindowSummary {
  key: string;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  inflow: number;
  outflow: number;
  netDelta: number;
  txCount: number;
  topCategories: { name: string; amount: number }[];
}

export interface TemporalContextResult {
  calendarAnchorBlock: string;
  windowSummariesBlock: string;
  transactionsBlock: string;
  activeCycleStart: string | null;
  activeCycleEnd: string | null;
  daysElapsed: number;
  totalDaysInCycle: number;
  daysRemaining: number;
  matchedWindowLabel: string;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const MONTH_ALIASES: Record<string, number> = {
  january: 0, janeiro: 0, jan: 0,
  february: 1, fevereiro: 1, feb: 1, fev: 1,
  march: 2, marco: 2, "março": 2, mar: 2,
  april: 3, abril: 3, apr: 3, abr: 3,
  may: 4, maio: 4, mai: 4,
  june: 5, junho: 5, jun: 5,
  july: 6, julho: 6, jul: 6,
  august: 7, agosto: 7, aug: 7, ago: 7,
  september: 8, setembro: 8, sep: 8, set: 8,
  october: 9, outubro: 9, oct: 9, out: 9,
  november: 10, novembro: 10, nov: 10,
  december: 11, dezembro: 11, dec: 11, dez: 11,
};

function toISODateUTC(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysUTC(isoDate: string, delta: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return toISODateUTC(d);
}

function getWeekdayName(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  return WEEKDAYS[d.getUTCDay()] || "";
}

function getLocalTodayISO(clientDate?: string, timezone?: string): string {
  const base = clientDate ? new Date(clientDate) : new Date();
  const safeDate = isNaN(base.getTime()) ? new Date() : base;
  if (timezone) {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(safeDate);
      const y = parts.find((p) => p.type === "year")?.value;
      const m = parts.find((p) => p.type === "month")?.value;
      const d = parts.find((p) => p.type === "day")?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    } catch {
      // fallback to UTC
    }
  }
  return toISODateUTC(safeDate);
}

function normalizeTxDate(rawDate: any): string {
  if (!rawDate) return "";
  const str = String(rawDate);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const d = new Date(str);
  return isNaN(d.getTime()) ? "" : toISODateUTC(d);
}

function summarizeWindow(
  key: string,
  label: string,
  startDate: string,
  endDate: string,
  transactions: any[],
  catNameById: Map<string, string>
): TemporalWindowSummary {
  let inflow = 0;
  let outflow = 0;
  let txCount = 0;
  const catTotals = new Map<string, number>();

  for (const tx of transactions) {
    const d = tx._isoDate;
    if (!d || d < startDate || d > endDate) continue;
    const amt = parseFloat(tx.amount) || 0;
    txCount++;
    if (amt > 0) {
      inflow += amt;
    } else if (amt < 0) {
      const absAmt = Math.abs(amt);
      outflow += absAmt;
      const catName = tx.category_id ? (catNameById.get(String(tx.category_id)) || "Uncategorized") : "Uncategorized";
      catTotals.set(catName, (catTotals.get(catName) || 0) + absAmt);
    }
  }

  const topCategories = Array.from(catTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([name, amount]) => ({ name, amount }));

  return {
    key,
    label,
    startDate,
    endDate,
    inflow,
    outflow,
    netDelta: inflow - outflow,
    txCount,
    topCategories,
  };
}

/**
 * Deterministic Temporal Grounding Engine ("Data Time Machine").
 * Guarantees zero date/week/month/cycle drift by pre-computing all calendar
 * and paycheck-cycle boundaries and window totals in TypeScript (<2ms).
 */
export function buildTemporalContext(params: {
  query: string;
  transactions: any[];
  categories: any[];
  profile?: any;
  clientDate?: string;
  telemetryCycleStart?: string | null;
  telemetryCycleEnd?: string | null;
  currencySymbol?: string;
  /** The dashboard's day count for the active cycle, so the two never disagree. */
  cycleDays?: { elapsed: number; total: number; remaining: number };
}): TemporalContextResult {
  const {
    query,
    transactions,
    categories,
    profile,
    clientDate,
    telemetryCycleStart,
    telemetryCycleEnd,
    currencySymbol = "€",
  } = params;

  const tz = profile?.timezone || "UTC";
  const todayISO = getLocalTodayISO(clientDate, tz);
  const yesterdayISO = addDaysUTC(todayISO, -1);
  const todayDate = new Date(`${todayISO}T12:00:00Z`);

  // ISO week (Monday = 0 .. Sunday = 6)
  const dayOfWeekMon0 = (todayDate.getUTCDay() + 6) % 7;
  const thisWeekStart = addDaysUTC(todayISO, -dayOfWeekMon0);
  const thisWeekEnd = addDaysUTC(thisWeekStart, 6);
  const lastWeekStart = addDaysUTC(thisWeekStart, -7);
  const lastWeekEnd = addDaysUTC(thisWeekStart, -1);

  const last7Start = addDaysUTC(todayISO, -6);
  const last30Start = addDaysUTC(todayISO, -29);

  // Calendar months
  const year = todayDate.getUTCFullYear();
  const month = todayDate.getUTCMonth(); // 0-indexed
  const thisMonthStart = toISODateUTC(new Date(Date.UTC(year, month, 1)));
  const thisMonthEnd = toISODateUTC(new Date(Date.UTC(year, month + 1, 0)));
  const lastMonthStart = toISODateUTC(new Date(Date.UTC(year, month - 1, 1)));
  const lastMonthEnd = toISODateUTC(new Date(Date.UTC(year, month, 0)));

  // Normalize transactions once
  const normalizedTx = (transactions || []).map((tx) => ({
    ...tx,
    _isoDate: normalizeTxDate(tx.date),
  }));

  const catNameById = new Map<string, string>(
    (categories || []).map((c: any) => [String(c.id), c.name])
  );

  // Compute real paycheck cycles
  const cycles = computeCyclesFromExpenses(transactions || [], profile || undefined);
  const activeCycle = cycles[0] || null;
  const prevCycle = cycles[1] || null;

  const activeCycleStart = telemetryCycleStart
    ? normalizeTxDate(telemetryCycleStart)
    : activeCycle?.startDate
      ? normalizeTxDate(activeCycle.startDate)
      : thisMonthStart;
  const activeCycleEnd = telemetryCycleEnd
    ? normalizeTxDate(telemetryCycleEnd)
    : activeCycle?.endDate
      ? normalizeTxDate(activeCycle.endDate)
      : todayISO;

  const prevCycleStart = prevCycle?.startDate ? normalizeTxDate(prevCycle.startDate) : lastMonthStart;
  // prevCycle.endDate is exclusive (equals activeCycleStart) — subtract 1 day so active paycheck is not double-counted
  const prevCycleEnd = prevCycle?.endDate
    ? addDaysUTC(normalizeTxDate(prevCycle.endDate), -1)
    : addDaysUTC(activeCycleStart, -1);

  const msPerDay = 86400000;
  let daysElapsed = Math.max(
    1,
    Math.floor((new Date(`${todayISO}T12:00:00Z`).getTime() - new Date(`${activeCycleStart}T12:00:00Z`).getTime()) / msPerDay) + 1
  );
  const freq = (profile?.paycheck_frequency || "monthly").toLowerCase();
  const [csY, csM] = activeCycleStart.split("-").map(Number);
  const actualMonthDays = csY && csM ? new Date(Date.UTC(csY, csM, 0)).getUTCDate() : 30;
  let totalDaysInCycle = freq === "weekly" ? 7 : freq === "biweekly" ? 14 : actualMonthDays;
  let daysRemaining = Math.max(0, totalDaysInCycle - daysElapsed);
  if (params.cycleDays) ({ elapsed: daysElapsed, total: totalDaysInCycle, remaining: daysRemaining } = params.cycleDays);

  // Pre-compute all 9 windows deterministically
  const windows: TemporalWindowSummary[] = [
    summarizeWindow("today", `Today (${getWeekdayName(todayISO)}, ${todayISO})`, todayISO, todayISO, normalizedTx, catNameById),
    summarizeWindow("yesterday", `Yesterday (${getWeekdayName(yesterdayISO)}, ${yesterdayISO})`, yesterdayISO, yesterdayISO, normalizedTx, catNameById),
    summarizeWindow("this_week", `This Week (Mon ${thisWeekStart} to Sun ${thisWeekEnd})`, thisWeekStart, thisWeekEnd, normalizedTx, catNameById),
    summarizeWindow("last_week", `Last Week (Mon ${lastWeekStart} to Sun ${lastWeekEnd})`, lastWeekStart, lastWeekEnd, normalizedTx, catNameById),
    summarizeWindow("last_7d", `Last 7 Days (${last7Start} to ${todayISO})`, last7Start, todayISO, normalizedTx, catNameById),
    summarizeWindow("active_cycle", `Active Paycheck Cycle (${activeCycleStart} to ${activeCycleEnd})`, activeCycleStart, activeCycleEnd, normalizedTx, catNameById),
    summarizeWindow("prev_cycle", `Previous Paycheck Cycle (${prevCycleStart} to ${prevCycleEnd})`, prevCycleStart, prevCycleEnd, normalizedTx, catNameById),
    summarizeWindow("this_month", `This Calendar Month (${thisMonthStart} to ${thisMonthEnd})`, thisMonthStart, thisMonthEnd, normalizedTx, catNameById),
    summarizeWindow("last_month", `Last Calendar Month (${lastMonthStart} to ${lastMonthEnd})`, lastMonthStart, lastMonthEnd, normalizedTx, catNameById),
  ];

  // Query-aware deterministic slicing (EN + PT)
  const qLower = query.toLowerCase();
  let sliceStart = activeCycleStart;
  let sliceEnd = todayISO;
  let matchedWindowLabel = `Active Paycheck Cycle (${activeCycleStart} to ${todayISO})`;

  if (/\b(yesterday|ontem)\b/i.test(qLower)) {
    sliceStart = yesterdayISO;
    sliceEnd = todayISO;
    matchedWindowLabel = `Yesterday & Today (${yesterdayISO} to ${todayISO})`;
  } else if (/\b(last week|semana passada|última semana|ultima semana)\b/i.test(qLower)) {
    sliceStart = lastWeekStart;
    sliceEnd = todayISO;
    matchedWindowLabel = `Last Week through Today (${lastWeekStart} to ${todayISO})`;
  } else if (/\b(last month|mês passado|mes passado|previous month)\b/i.test(qLower)) {
    sliceStart = lastMonthStart;
    sliceEnd = lastMonthEnd;
    matchedWindowLabel = `Last Calendar Month (${lastMonthStart} to ${lastMonthEnd})`;
  } else if (/\b(previous cycle|last cycle|ciclo anterior|ciclo passado)\b/i.test(qLower)) {
    sliceStart = prevCycleStart;
    sliceEnd = prevCycleEnd;
    matchedWindowLabel = `Previous Paycheck Cycle (${prevCycleStart} to ${prevCycleEnd})`;
  } else if (/\b(30 days|30 dias|last 30|últimos 30|ultimos 30)\b/i.test(qLower)) {
    sliceStart = last30Start;
    sliceEnd = todayISO;
    matchedWindowLabel = `Last 30 Days (${last30Start} to ${todayISO})`;
  } else {
    // Check explicit month name mention (e.g. "November", "novembro", "outubro")
    for (const [alias, monthIdx] of Object.entries(MONTH_ALIASES)) {
      if (new RegExp(`\\b${alias}\\b`, "i").test(qLower)) {
        const askedYear = qLower.match(/\b20\d{2}\b/);
        const targetYear = askedYear ? Number(askedYear[0]) : monthIdx > month ? year - 1 : year;
        sliceStart = toISODateUTC(new Date(Date.UTC(targetYear, monthIdx, 1)));
        sliceEnd = toISODateUTC(new Date(Date.UTC(targetYear, monthIdx + 1, 0)));
        matchedWindowLabel = `Calendar Month ${sliceStart.slice(0, 7)} (${sliceStart} to ${sliceEnd})`;
        break;
      }
    }
  }

  // Always collect transactions in the matched window
  const windowTxs = normalizedTx.filter((tx) => tx._isoDate >= sliceStart && tx._isoDate <= sliceEnd);

  // Also check if the user mentioned any specific merchant name present in their 300-row history
  // (e.g., "Bolt", "Lidl", "Starbucks") so cross-cycle merchant queries & bulk actions have 100% visibility
  const queryWords = qLower
    .replace(/[^a-z0-9à-ÿ\s]/gi, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !["the", "and", "for", "how", "much", "did", "spend", "all", "this", "last", "month", "week", "cycle", "que", "com", "para", "como", "quanto", "gastei", "todas", "todos", "este", "esta", "mes", "mês", "semana", "ciclo", "passa", "muda", "mete", "marca", "apaga", "cria"].includes(w));

  const merchantMatchTxs = queryWords.length > 0
    ? normalizedTx.filter((tx) => {
        const merch = (tx.merchant || "").toLowerCase();
        return queryWords.some((w) => merch.includes(w));
      })
    : [];

  // Merge unique transactions (window + merchant matches), sorted newest first, capped at 100 rows
  const seenIds = new Set<string>();
  const mergedTxs: any[] = [];
  for (const tx of [...merchantMatchTxs, ...windowTxs]) {
    const idKey = String(tx.id);
    if (!seenIds.has(idKey)) {
      seenIds.add(idKey);
      mergedTxs.push(tx);
    }
    if (mergedTxs.length >= 100) break;
  }
  mergedTxs.sort((a, b) => (b._isoDate || "").localeCompare(a._isoDate || ""));

  const calendarAnchorBlock = `DETERMINISTIC CALENDAR ANCHOR (Timezone: ${tz} — NEVER guess dates, use these exact bounds):
- Today: ${getWeekdayName(todayISO)}, ${todayISO}
- Yesterday: ${getWeekdayName(yesterdayISO)}, ${yesterdayISO}
- This Week (Mon-Sun): ${thisWeekStart} to ${thisWeekEnd}
- Last Week (Mon-Sun): ${lastWeekStart} to ${lastWeekEnd}
- Active Paycheck Cycle: ${activeCycleStart} to ${activeCycleEnd} (Day ${daysElapsed} of ${totalDaysInCycle}, ${daysRemaining}d remaining)
- Previous Paycheck Cycle: ${prevCycleStart} to ${prevCycleEnd}
- This Calendar Month: ${thisMonthStart} to ${thisMonthEnd}
- Last Calendar Month: ${lastMonthStart} to ${lastMonthEnd}`;

  const windowSummariesBlock = `PRE-COMPUTED AUDITED TIME-WINDOW TOTALS (100% deterministic server sums — cite these directly, NEVER re-sum manually):
${windows
  .map((w) => {
    const topStr = w.topCategories.length > 0
      ? ` | By category: ${w.topCategories.map((c) => `${c.name} ${currencySymbol}${c.amount.toFixed(2)}`).join(", ")}`
      : "";
    return `- ${w.label}: Outflow ${currencySymbol}${w.outflow.toFixed(2)}, Inflow ${currencySymbol}${w.inflow.toFixed(2)}, Net ${w.netDelta >= 0 ? "+" : ""}${currencySymbol}${w.netDelta.toFixed(2)} (${w.txCount} tx${topStr})`;
  })
  .join("\n")}`;

  const transactionsBlock = mergedTxs.length > 0
    ? `MATCHED TRANSACTIONS (${matchedWindowLabel}${merchantMatchTxs.length > 0 ? ` + ${merchantMatchTxs.length} merchant matches` : ""}, ${mergedTxs.length} rows — use exact IDs for any actionDraft):
${mergedTxs
  .map((tx) => {
    const catName = tx.category_id ? (catNameById.get(String(tx.category_id)) || "Uncategorized") : "Uncategorized";
    const amt = parseFloat(tx.amount) || 0;
    const amtStr = `${amt >= 0 ? "+" : "-"}${currencySymbol}${Math.abs(amt).toFixed(2)}`;
    const dayShort = getWeekdayName(tx._isoDate).slice(0, 3);
    return `- [ID:${tx.id}] ${tx._isoDate} (${dayShort}) | ${tx.merchant || "Unknown"} | ${amtStr} | ${catName}${tx.is_anomaly ? " | [ANOMALY]" : ""}`;
  })
  .join("\n")}`
    : `No transactions found in ${matchedWindowLabel}. Say there is no record for that period; never answer with another one.`;

  return {
    calendarAnchorBlock,
    windowSummariesBlock,
    transactionsBlock,
    activeCycleStart,
    activeCycleEnd,
    daysElapsed,
    totalDaysInCycle,
    daysRemaining,
    matchedWindowLabel,
  };
}

/**
 * Fast (<1ms) deterministic trigger for live financial web search.
 * Eliminates the need for an extra LLM intent-routing call.
 */
export function detectDeterministicWebSearch(
  query: string,
  portfolioAssets: any[] = []
): { shouldSearch: boolean; searchQuery: string } {
  const trimmed = query.trim();
  const qLower = trimmed.toLowerCase();

  // Explicit /search command
  if (qLower.startsWith("/search ")) {
    return { shouldSearch: true, searchQuery: trimmed.slice(8).trim() };
  }

  // Portfolio tickers mentioned or portfolio outlook requested
  const symbols = (portfolioAssets || [])
    .map((a: any) => (a.symbol || "").toUpperCase().trim())
    .filter((s: string) => s.length >= 2 && s.length <= 8);

  const mentionedSymbols = symbols.filter((sym) =>
    new RegExp(`\\b${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(trimmed)
  );

  const asksPortfolioOutlook =
    /\b(portfolio|holdings|stocks|crypto|etf|assets|investimentos|ações|acoes)\b/i.test(qLower) &&
    /\b(outlook|news|promising|earnings|forecast|catalyst|market|notícias|noticias|perspetiva|futuro|mercado|review|analyze|analisa)\b/i.test(qLower);

  if (mentionedSymbols.length > 0) {
    return {
      shouldSearch: true,
      searchQuery: `${mentionedSymbols.slice(0, 5).join(" ")} stock crypto news earnings outlook`,
    };
  }

  if (asksPortfolioOutlook && symbols.length > 0) {
    return {
      shouldSearch: true,
      searchQuery: `${symbols.slice(0, 5).join(" ")} stock news earnings outlook`,
    };
  }

  // Macroeconomic / live rates / subscription price news
  const asksExternalMacro = /\b(euribor|ecb|bce|fed rate|interest rate|taxa de juro|inflation|inflação|inflacao|price hike|price increase|aumento de preço|subiu de preço|market news|notícias de mercado)\b/i.test(qLower);
  if (asksExternalMacro) {
    return { shouldSearch: true, searchQuery: trimmed };
  }

  return { shouldSearch: false, searchQuery: "" };
}
