/** What the Android home screen widgets draw, taken from the same cycle numbers as the dashboard. */

import type { computeCycleNumbers } from "./cycle-numbers"

export interface PortfolioSummary {
  total: number
  change: number
  changePct: number
  points: number[]
}

type CycleNumbers = ReturnType<typeof computeCycleNumbers>

const DAY = 86400000
const round = (value: number) => Math.round(value * 100) / 100

export function widgetSummary(
  numbers: CycleNumbers,
  options: { currency: string; language?: string; today: Date; portfolio?: PortfolioSummary | null },
) {
  const { expenses, currentCycle, injectedStartBalance: start, daysElapsed, totalDaysInCycle, projection } = numbers
  const balance = numbers.cycleEndBalance
  const first = new Date(currentCycle?.startDate || options.today)
  const firstDay = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate())

  const actual = Array.from({ length: daysElapsed }, (_, i) => {
    if (i === daysElapsed - 1) return round(balance)
    const endOfDay = firstDay + (i + 1) * DAY
    return round(
      expenses
        .filter((tx) => new Date(tx.date).getTime() < endOfDay)
        .reduce((total, tx) => total + (parseFloat(tx.amount) || 0), start),
    )
  })

  const forecast = [round(balance)]
  for (let i = daysElapsed; i <= totalDaysInCycle; i++) {
    forecast.push(round(start + projection.dailyInflow[i] - projection.dailySpend[i]))
  }

  return {
    hasData: expenses.length > 0 || numbers.currentBalance !== null,
    currency: options.currency,
    language: options.language ?? "pt-PT",
    safeToday: numbers.safeDailySpend,
    balance,
    projectedClose: numbers.projectedEndBalance,
    dailyBurn: numbers.dailyBurn,
    daysLeft: numbers.daysRemaining,
    pending: numbers.unclassifiedCount,
    cycleStart: firstDay,
    cycleEnd: firstDay + totalDaysInCycle * DAY,
    actual,
    forecast,
    portfolio: options.portfolio ?? null,
    updatedAt: options.today.getTime(),
  }
}
