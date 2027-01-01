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
      badgeLabel: "Closed Cycle",
      headline: `Closed with ${netSign}${fmt(estimatedFinalBalance)} liquidity · ${cleanDaysCount} zero-spend days.`,
      subline: `Average daily burn was ${fmt(cleanTotalOut / Math.max(1, daysElapsed))}/d across ${totalDaysInCycle} days.`,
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
      badgeLabel: "Cycle Closing",
      headline: `${daysRemaining === 1 ? "Final day" : `${daysRemaining} days left`} in cycle · projected close ${surplusSign}${fmtInt(projectedSurplus)}.`,
      subline: `${cleanDaysCount} zero-spend days logged so far · avg burn ${fmt(cleanTotalOut / Math.max(1, daysElapsed))}/d.`,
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
    const when = nextBill.daysUntil === 0 ? "today" : nextBill.daysUntil === 1 ? "tomorrow" : "in 2 days"
    return {
      tone: "heads_up",
      badgeLabel: "Upcoming Debit",
      headline: `${nextBill.merchant} (${fmt(nextBill.amount)}) lands ${when} — already reserved in your runway.`,
      subline: `${daysRemaining}d to payday · ${fmt(safeDailySpend)}/d safe discretionary margin remaining.`,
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
    const driver = topCategoryName ? `, led by ${topCategoryName}` : ""
    return {
      tone: "drift",
      badgeLabel: `Pace ${velocity.toFixed(2)}x`,
      headline: `Spending pace is running ahead (${velocity.toFixed(2)}x)${driver}.`,
      subline: `Holding near ${fmt(safeDailySpend)}/d over the next ${daysRemaining} days restores your target close.`,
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
      badgeLabel: `Day ${daysElapsed} of ${totalDaysInCycle}`,
      headline: upcomingBillsTotal > 0
        ? `Fresh cycle · ${fmtInt(upcomingBillsTotal)} in scheduled bills reserved ahead.`
        : `Fresh paycheck cycle calibrated across ${totalDaysInCycle} days.`,
      subline: `Safe variable margin starts at ${fmt(safeDailySpend)}/d to stay inside your ${fmtInt(effectiveTargetSpend)} budget.`,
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
      badgeLabel: "Clean Day",
      headline: `Zero outflows today so far — closing at ${currencySymbol}0 lifts tomorrow's margin to ${fmt(projectedTomorrowIfClean)}/d.`,
      subline: nextBill
        ? `Next scheduled debit: ${nextBill.merchant} (${fmt(nextBill.amount)}) in ${nextBill.daysUntil}d.`
        : `Day ${daysElapsed} of ${totalDaysInCycle} · ${cleanDaysCount} zero-spend days this cycle.`,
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
    badgeLabel: `Pace ${velocity.toFixed(2)}x`,
    headline: `Day ${daysElapsed} of ${totalDaysInCycle} · steady pace with ${fmt(safeDailySpend)}/d safe through payday.`,
    subline: nextBill
      ? `Next recurring debit: ${nextBill.merchant} (${fmt(nextBill.amount)}) in ${nextBill.daysUntil}d · ${fmt(todaySpend)} spent today.`
      : `${fmt(todaySpend)} spent today · ${cleanDaysCount} zero-spend days so far this cycle.`,
    safeDailySpend,
    projectedTomorrowIfClean,
    todaySpend,
    daysRemaining,
    cleanDaysCount,
    nextBill,
  }
}
