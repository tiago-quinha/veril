import { t as tr } from "@/lib/i18n"
/**
 * Deterministic Editorial Daily Briefing Engine (<1ms, 0 API tokens).
 * Turns raw cycle math into one calm, factual, context-aware sentence
 * aligned with the 8:30 AM Morning Outlook push notification.
 */

import { enrichMerchant } from "./merchant-enrichment"

export type BriefingTone = "calm" | "clean" | "heads_up" | "drift" | "closing" | "fresh"

export interface UpcomingBillItem {
  date?: string
  merchant?: string
  amount?: number
  daysUntil?: number
}

export interface CycleBriefing {
  tone: BriefingTone
  badgeLabel: string
  headline: string
  subline: string
  safeDailySpend: number
  projectedTomorrowIfClean: number
  todaySpend: number
  daysRemaining: number
  cleanDaysCount: number
  nextBill: {
    merchant: string
    amount: number
    daysUntil: number
  } | null
}

export interface BriefingInput {
  expenses: any[]
  totalOut: number
  totalIn: number
  cleanTotalOut: number
  daysElapsed: number
  totalDaysInCycle: number
  velocity: number
  projectedSurplus: number
  estimatedFinalBalance: number
  effectiveTargetSpend: number
  /** Money on record right now. Leave undefined when the person never set a balance. */
  availableBalance?: number
  upcomingBills?: UpcomingBillItem[]
  topCategoryName?: string
  currencySymbol: string
  isCurrentCycle: boolean
  startDate: Date
  today: Date
}

export function buildCycleBriefing(input: BriefingInput): CycleBriefing {
  const {
    expenses,
    totalOut,
    cleanTotalOut,
    daysElapsed,
    totalDaysInCycle,
    velocity,
    projectedSurplus,
    estimatedFinalBalance,
    effectiveTargetSpend,
    availableBalance,
    upcomingBills = [],
    topCategoryName,
    currencySymbol,
    isCurrentCycle,
    startDate,
    today,
  } = input

  const daysRemaining = Math.max(1, totalDaysInCycle - daysElapsed)
  const todayStr = today.toISOString().slice(0, 10)

  // Compute today's spend & clean (€0 spend) days count in the cycle so far
  const spentByDay = new Map<string, number>()
  let todaySpend = 0
  for (const e of expenses) {
    const amt = parseFloat(e.amount?.toString() || "0") || 0
    if (amt < 0) {
      const dKey = typeof e.date === "string" ? e.date.slice(0, 10) : new Date(e.date).toISOString().slice(0, 10)
      spentByDay.set(dKey, (spentByDay.get(dKey) || 0) + Math.abs(amt))
      if (dKey === todayStr) todaySpend += Math.abs(amt)
    }
  }

  let cleanDaysCount = 0
  const startUtc = Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate())
  for (let i = 0; i < daysElapsed; i++) {
    const d = new Date(startUtc + i * 86400000).toISOString().slice(0, 10)
    if ((spentByDay.get(d) || 0) === 0) cleanDaysCount++
  }

  // Sum upcoming bills still due this cycle
  const futureBills = upcomingBills
    .map((b) => {
      const bTime = b.date ? Date.parse(b.date) : NaN
      const todayMidnight = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
      const daysUntil =
        typeof b.daysUntil === "number"
          ? b.daysUntil
          : !isNaN(bTime)
            ? Math.round((bTime - todayMidnight) / 86400000)
            : 99
      return {
        merchant: enrichMerchant(b.merchant).displayName,
        amount: Math.abs(Number(b.amount) || 0),
        daysUntil,
      }
    })
    .filter((b) => b.amount > 0 && b.daysUntil >= 0 && b.daysUntil <= daysRemaining)
    .sort((a, b) => a.daysUntil - b.daysUntil)

  const nextBill = futureBills[0] || null
  const upcomingBillsTotal = futureBills.reduce((sum, b) => sum + b.amount, 0)

  // Remaining discretionary runway: respects budget target, upcoming fixed bills, and excludes marked one-off anomalies
  // It can never be more than what is actually in the account once those bills are paid.
  const remainingTargetRunway = Math.max(0, Math.min(
    effectiveTargetSpend - cleanTotalOut - upcomingBillsTotal,
    (availableBalance ?? Infinity) - upcomingBillsTotal,
  ))
  const safeDailySpend = parseFloat((remainingTargetRunway / daysRemaining).toFixed(2))
  const projectedTomorrowIfClean =
    daysRemaining > 1
      ? parseFloat((remainingTargetRunway / (daysRemaining - 1)).toFixed(2))
      : safeDailySpend

  const fmt = (n: number) => `${currencySymbol}${Math.abs(n).toFixed(2)}`
  const fmtInt = (n: number) => `${currencySymbol}${Math.round(Math.abs(n))}`

  // Historical / closed cycle view
  if (!isCurrentCycle) {
    const netSign = estimatedFinalBalance >= 0 ? "+" : "-"
    return {
      tone: "calm",
      badgeLabel: tr("Closed Cycle"),
      headline: tr("Closed with {0}{1} liquidity · {2} zero-spend days.", { "0": netSign, "1": fmt(estimatedFinalBalance), "2": cleanDaysCount }),
      subline: tr("Average daily burn was {0}/d across {1} days.", { "0": fmt(cleanTotalOut / Math.max(1, daysElapsed)), "1": totalDaysInCycle }),
      safeDailySpend: 0,
      projectedTomorrowIfClean: 0,
      todaySpend: 0,
      daysRemaining: 0,
      cleanDaysCount,
      nextBill: null,
    }
  }

  // State 1: Cycle Closing (last 2 days)
  if (daysRemaining <= 2) {
    const surplusSign = projectedSurplus >= 0 ? "+" : "-"
    return {
      tone: "closing",
      badgeLabel: tr("Cycle Closing"),
      headline: tr("{0} in cycle · projected close {1}{2}.", { "0": daysRemaining === 1 ? tr("Final day") : tr("{0} days left", { "0": daysRemaining }), "1": surplusSign, "2": fmtInt(projectedSurplus) }),
      subline: tr("{0} zero-spend days logged so far · avg burn {1}/d.", { "0": cleanDaysCount, "1": fmt(cleanTotalOut / Math.max(1, daysElapsed)) }),
      safeDailySpend,
      projectedTomorrowIfClean,
      todaySpend,
      daysRemaining,
      cleanDaysCount,
      nextBill,
    }
  }

  // State 2: Bill due within 48 hours
  if (nextBill && nextBill.daysUntil <= 2) {
    const when = nextBill.daysUntil === 0 ? tr("today") : nextBill.daysUntil === 1 ? tr("tomorrow") : tr("in 2 days")
    return {
      tone: "heads_up",
      badgeLabel: tr("Upcoming Debit"),
      headline: tr("{0} ({1}) lands {2} — already reserved in your runway.", { "0": nextBill.merchant, "1": fmt(nextBill.amount), "2": when }),
      subline: tr("{0}d to payday · {1}/d safe discretionary margin remaining.", { "0": daysRemaining, "1": fmt(safeDailySpend) }),
      safeDailySpend,
      projectedTomorrowIfClean,
      todaySpend,
      daysRemaining,
      cleanDaysCount,
      nextBill,
    }
  }

  // State 3: Velocity spike (> 1.18x)
  if (velocity > 1.18 && daysElapsed >= 3) {
    const driver = topCategoryName ? tr(", led by {0}", { "0": topCategoryName }) : ""
    return {
      tone: "drift",
      badgeLabel: tr("Pace {0}x", { "0": velocity.toFixed(2) }),
      headline: tr("Spending pace is running ahead ({0}x){1}.", { "0": velocity.toFixed(2), "1": driver }),
      subline: tr("Holding near {0}/d over the next {1} days restores your target close.", { "0": fmt(safeDailySpend), "1": daysRemaining }),
      safeDailySpend,
      projectedTomorrowIfClean,
      todaySpend,
      daysRemaining,
      cleanDaysCount,
      nextBill,
    }
  }

  // State 4: Fresh cycle (Days 1-3)
  if (daysElapsed <= 3) {
    return {
      tone: "fresh",
      badgeLabel: tr("Day {0} of {1}", { "0": daysElapsed, "1": totalDaysInCycle }),
      headline: upcomingBillsTotal > 0
        ? tr("Fresh cycle · {0} in scheduled bills reserved ahead.", { "0": fmtInt(upcomingBillsTotal) })
        : tr("Fresh paycheck cycle calibrated across {0} days.", { "0": totalDaysInCycle }),
      subline: tr("Safe variable margin starts at {0}/d to stay inside your {1} budget.", { "0": fmt(safeDailySpend), "1": fmtInt(effectiveTargetSpend) }),
      safeDailySpend,
      projectedTomorrowIfClean,
      todaySpend,
      daysRemaining,
      cleanDaysCount,
      nextBill,
    }
  }

  // State 5: Zero-spend clean day today
  if (todaySpend === 0) {
    return {
      tone: "clean",
      badgeLabel: tr("Clean Day"),
      headline: tr("Zero outflows today so far — closing at {0}0 lifts tomorrow's margin to {1}/d.", { "0": currencySymbol, "1": fmt(projectedTomorrowIfClean) }),
      subline: nextBill
        ? tr("Next scheduled debit: {0} ({1}) in {2}d.", { "0": nextBill.merchant, "1": fmt(nextBill.amount), "2": nextBill.daysUntil })
        : tr("Day {0} of {1} · {2} zero-spend days this cycle.", { "0": daysElapsed, "1": totalDaysInCycle, "2": cleanDaysCount }),
      safeDailySpend,
      projectedTomorrowIfClean,
      todaySpend,
      daysRemaining,
      cleanDaysCount,
      nextBill,
    }
  }

  // Default: Calm steady state
  return {
    tone: "calm",
    badgeLabel: tr("Pace {0}x", { "0": velocity.toFixed(2) }),
    headline: tr("Day {0} of {1} · steady pace with {2}/d safe through payday.", { "0": daysElapsed, "1": totalDaysInCycle, "2": fmt(safeDailySpend) }),
    subline: nextBill
      ? tr("Next recurring debit: {0} ({1}) in {2}d · {3} spent today.", { "0": nextBill.merchant, "1": fmt(nextBill.amount), "2": nextBill.daysUntil, "3": fmt(todaySpend) })
      : tr("{0} spent today · {1} zero-spend days so far this cycle.", { "0": fmt(todaySpend), "1": cleanDaysCount }),
    safeDailySpend,
    projectedTomorrowIfClean,
    todaySpend,
    daysRemaining,
    cleanDaysCount,
    nextBill,
  }
}
