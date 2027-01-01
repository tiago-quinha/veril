/**
 * The one place where a paycheck cycle's numbers are worked out.
 * The dashboard, the assistant, notifications and the widget all read from here,
 * so the same question always gets the same answer.
 */

import { limitFor } from "./budget-limits"
import { buildCycleBriefing } from "./briefing-engine"
import { runEmpiricalProjection } from "./projection-engine"
import { mainBalance } from "./wallets"

/** λ, the recency decay of the forecast. */
export const DEFAULT_DECAY = 0.12

export interface CycleNumbersInput {
  /** Every transaction of one account (main, or a single card). */
  allExpenses: any[]
  cycles: any[]
  cycleId?: string
  balances: any[]
  budgets: any[]
  categories: any[]
  profile?: any
  today: Date
  /** A card has no monthly target: what is on it is the limit. */
  spendLimitOverride?: number
  overrides?: any[]
  dismissedMerchants?: string[]
  currencySymbol?: string
}

const amountOf = (tx: any) => parseFloat(tx.amount) || 0
const timeOf = (date: any) => new Date(date).getTime()
const utcDay = (date: any) => {
  const d = new Date(date)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}
const sum = (txs: any[]) => txs.reduce((total, tx) => total + amountOf(tx), 0)
const within = (txs: any[], cycle: any) => {
  const start = timeOf(cycle.startDate)
  const end = cycle.endDate ? timeOf(cycle.endDate) : Infinity
  return txs.filter((tx) => timeOf(tx.date) >= start && timeOf(tx.date) < end)
}

/** What the account held when a cycle began. */
export function startBalance(cycle: any, balances: any[], txs: any[]): number {
  const start = timeOf(cycle.startDate)
  const byTime = [...balances].sort((a, b) => timeOf(a.date) - timeOf(b.date))
  // The latest balance typed during the cycle is the truth: walk back from it
  const end = cycle.endDate ? timeOf(cycle.endDate) : Infinity
  const during = byTime.filter((b) => timeOf(b.date) > start && timeOf(b.date) < end).pop()
  if (during) {
    return amountOf(during) - sum(txs.filter((tx) => timeOf(tx.date) >= start && timeOf(tx.date) < timeOf(during.date)))
  }
  const before = byTime.filter((b) => timeOf(b.date) <= start).pop()
  if (!before) return 0
  return amountOf(before) + sum(txs.filter((tx) => timeOf(tx.date) >= timeOf(before.date) && timeOf(tx.date) < start))
}

export function computeCycleNumbers(input: CycleNumbersInput) {
  const { allExpenses, cycles, balances, budgets, categories, profile, today, currencySymbol = "" } = input

  const currentCycle = cycles.find((c) => c.id === input.cycleId) || cycles[0] || null
  const currentIndex = cycles.findIndex((c) => c.id === currentCycle?.id)
  const isCurrentCycle = currentIndex === 0 || !currentCycle?.endDate
  const previousCycle = currentIndex !== -1 && currentIndex < cycles.length - 1 ? cycles[currentIndex + 1] : null

  const expenses = currentCycle ? within(allExpenses, currentCycle) : allExpenses
  const allPastExpenses = currentCycle ? allExpenses.filter((tx) => timeOf(tx.date) < timeOf(currentCycle.startDate)) : []
  const previousExpenses = previousCycle ? within(allExpenses, previousCycle) : []

  const injectedStartBalance = currentCycle ? startBalance(currentCycle, balances, allExpenses) : 0

  let totalOut = 0
  let totalAnomalies = 0
  let totalIn = 0
  for (const tx of expenses) {
    const amount = amountOf(tx)
    if (amount < 0) {
      totalOut -= amount
      if (tx.is_anomaly) totalAnomalies -= amount
    } else totalIn += amount
  }
  const cleanTotalOut = totalOut - totalAnomalies
  const netChange = totalIn - totalOut
  const cycleEndBalance = injectedStartBalance + netChange
  const currentBalance = balances.length > 0 ? mainBalance(balances, allExpenses) : null

  // Calendar days. A calendar month already has an end date, which may still be ahead.
  const lastDay = currentCycle?.endDate ? Math.min(utcDay(currentCycle.endDate), utcDay(today)) : utcDay(today)
  const daysElapsed = currentCycle
    ? Math.max(1, Math.floor((lastDay - utcDay(currentCycle.startDate)) / 86400000) + 1)
    : 1
  const lengthOf = (c: any) => Math.max(1, Math.round((utcDay(c.endDate) - utcDay(c.startDate)) / 86400000))
  let totalDaysInCycle = 30
  if (currentCycle?.endDate) totalDaysInCycle = lengthOf(currentCycle)
  else if (currentCycle) {
    // "pc-0" is the stub between the 1st and the first salary, not a real cycle
    const completed = cycles.filter((c) => c.endDate && c.startDate && c.id !== "pc-0")
    const start = new Date(currentCycle.startDate)
    const expected = completed.length > 0
      ? Math.round(completed.reduce((total, c) => total + lengthOf(c), 0) / completed.length)
      : ({ weekly: 7, biweekly: 14 } as Record<string, number>)[String(profile?.paycheck_frequency)]
        ?? new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate()
    totalDaysInCycle = Math.max(daysElapsed, expected)
  }

  // Budgets follow the month the cycle starts in, else the category's latest one
  const cycleDate = new Date(currentCycle?.startDate || today)
  const month = cycleDate.getUTCMonth() + 1
  const year = cycleDate.getUTCFullYear()
  const spendingByCategory = categories
    .map((cat) => {
      const mine = expenses.filter((tx) => tx.category_id === cat.id)
      // Money paid back into a category takes off what was spent there
      const value = Math.max(0, -sum(mine))
      return {
        id: cat.id,
        name: cat.name,
        value,
        netBalance: sum(mine),
        limit: limitFor(budgets, cat.id, month, year),
        color: cat.color || "#09090B",
        prevValue: Math.max(0, -sum(previousExpenses.filter((tx) => tx.category_id === cat.id))),
      }
    })
    .filter((c) => c.value > 0 || c.limit > 0 || c.netBalance !== 0)
    .sort((a, b) => b.value - a.value)

  const budgetTotal = spendingByCategory.reduce((total, c) => total + (c.limit || 0), 0)
  const target = parseFloat(profile?.target_monthly_spend) || 1500
  // One or two limits (only coffee, say) are not a plan for the whole month
  const isWholePlan = spendingByCategory.filter((c) => c.limit > 0).length >= 3
  const spendLimit = input.spendLimitOverride ?? (isWholePlan ? budgetTotal : Math.max(target, budgetTotal))

  const decay = Number(profile?.decay_weight) || DEFAULT_DECAY
  const projection = runEmpiricalProjection({
    pastExpenses: allPastExpenses,
    currentExpenses: expenses,
    currentCycle,
    today,
    daysElapsed,
    totalDaysInCycle,
    overrides: input.overrides ?? profile?.projection_overrides ?? [],
    halfLifeDays: Math.LN2 / decay,
    targetMonthlySpend: spendLimit,
    startingBalance: injectedStartBalance,
    dismissedMerchants: input.dismissedMerchants ?? profile?.subscription_radar_preferences?.dismissed ?? [],
  })

  const projectedTotalOut = isCurrentCycle ? projection.projectedTotalSpend : totalOut
  const projectedTotalIn = isCurrentCycle ? projection.projectedTotalInflow : totalIn
  const projectedSurplus = projectedTotalIn - projectedTotalOut
  const projectedEndBalance = isCurrentCycle ? injectedStartBalance + projectedSurplus : cycleEndBalance

  // Without a salary on record, the pace is against the spending limit, never against an invented one
  const paycheck = currentCycle?.paycheckAmount > 0 ? currentCycle.paycheckAmount : Math.max(1, spendLimit)
  const velocity = totalOut / paycheck / Math.min(1, daysElapsed / totalDaysInCycle)

  // Everyday spending per day: no rent, no subscriptions, no one-offs. Nothing spent, nothing to report.
  const spentAnything = allExpenses.some((tx) => amountOf(tx) < 0 && !tx.is_anomaly)
  const dailyBurn = spentAnything ? parseFloat(projection.blendedDailyBurn.toFixed(2)) : 0

  const upcomingBills = (projection.upcomingBills || []).map((b: any) => ({
    date: b.dateStr || b.date,
    merchant: b.merchant,
    amount: b.amount,
  }))

  const briefing = buildCycleBriefing({
    expenses,
    totalOut,
    totalIn,
    cleanTotalOut,
    daysElapsed,
    totalDaysInCycle,
    velocity,
    projectedSurplus,
    estimatedFinalBalance: projectedEndBalance,
    effectiveTargetSpend: spendLimit,
    // What is on record today. The cycle-start balance is zero for anyone who joined mid-cycle.
    availableBalance: currentBalance ?? undefined,
    upcomingBills,
    topCategoryName: spendingByCategory[0]?.name,
    currencySymbol,
    isCurrentCycle,
    startDate: new Date(currentCycle?.startDate || today),
    today,
  })

  return {
    currentCycle,
    currentIndex,
    isCurrentCycle,
    previousCycle,
    expenses,
    allPastExpenses,
    previousExpenses,
    injectedStartBalance,
    totalIn,
    totalOut,
    totalAnomalies,
    cleanTotalOut,
    netChange,
    netFlow: netChange,
    cycleEndBalance,
    currentBalance,
    daysElapsed,
    totalDaysInCycle,
    daysRemaining: briefing.daysRemaining,
    spendingByCategory,
    spendLimit,
    projection,
    projectedTotalIn,
    projectedTotalOut,
    projectedSurplus,
    projectedEndBalance,
    velocity,
    dailyBurn,
    upcomingBills,
    briefing,
    safeDailySpend: briefing.safeDailySpend,
    unclassifiedCount: expenses.filter((tx) => !tx.category_id).length,
  }
}
