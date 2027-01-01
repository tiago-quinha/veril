import { SupabaseClient } from "@supabase/supabase-js"
import { getCycles } from "./cycles"
import { cache } from "./cache"
import { runEmpiricalProjection } from "./projection-engine"
import { fetchAllUserExpenses } from "./supabase-queries"
import { buildCycleBriefing } from "./briefing-engine"
import { mainBalance } from "./wallets"

export async function calculateServerTelemetry(supabase: SupabaseClient, userId: string, clientDateStr?: string) {
  const cacheKey = `telemetry:${userId}:${clientDateStr || 'now'}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  // 1. Fetch user profile
  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("paycheck_keyword, target_monthly_spend, target_monthly_income, decay_weight, projection_overrides, subscription_radar_preferences, timezone, currency")
    .eq("id", userId)
    .single()

  if (profileErr || !profile) {
    throw new Error(`Profile not found: ${profileErr?.message || "Unknown error"}`)
  }

  const userTimezone = profile.timezone || "UTC"
  
  // Calculate today in user's local timezone
  let today: Date
  if (clientDateStr) {
    today = new Date(clientDateStr)
  } else {
    try {
      const nowUtc = new Date()
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: userTimezone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
        hour12: false
      })
      const parts = formatter.formatToParts(nowUtc)
      const dateMap: Record<string, string> = {}
      parts.forEach(p => { dateMap[p.type] = p.value })
      today = new Date(Date.UTC(
        parseInt(dateMap.year, 10),
        parseInt(dateMap.month, 10) - 1,
        parseInt(dateMap.day, 10),
        parseInt(dateMap.hour || "0", 10),
        parseInt(dateMap.minute || "0", 10),
        parseInt(dateMap.second || "0", 10)
      ))
    } catch {
      today = new Date()
    }
  }

  const decayWeight = profile.decay_weight !== undefined && profile.decay_weight !== null ? Number(profile.decay_weight) : 0.12
  const halfLifeDays = Math.log(2) / (decayWeight || 0.12)
  const overrides = profile.projection_overrides || []
  const dismissedMerchants = profile.subscription_radar_preferences?.dismissed || []

  // 2. Fetch cycles
  const cycles = await getCycles(supabase, userId)
  if (cycles.length === 0) {
    const startOfMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)).toISOString()
    cycles.push({
      id: "default-0",
      label: `Cycle: 01 ${today.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })} - Present`,
      startDate: startOfMonth,
      endDate: null,
      paycheckAmount: 0
    })
  }

  const currentCycle = cycles[0]
  const dateObj = new Date(currentCycle.startDate)
  const cycleMonth = dateObj.getUTCMonth() + 1
  const cycleYear = dateObj.getUTCFullYear()

  // 3. Fetch all user transactions, categories, budgets, and balance snapshots in parallel
  const [allTxRes, categoriesRes, budgetsRes, balancesRes] = await Promise.all([
    fetchAllUserExpenses(supabase, userId, {
      select: "*",
      ascending: false,
    }),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", userId)
      .order("name"),
    supabase
      .from("budgets")
      .select("*")
      .eq("user_id", userId)
      .eq("month", cycleMonth)
      .eq("year", cycleYear),
    supabase
      .from("account_balance")
      .select("*")
      .eq("user_id", userId)
      .order("date", { ascending: false })
  ])

  const allExpenses = allTxRes.data || []
  const categories = categoriesRes.data || []
  const budgets = budgetsRes.data || []
  const balances = balancesRes.data || []

  // 4. In-Memory Time-Bounded Expense Partitions (Identical to DashboardView.tsx)
  const cycleStartTime = new Date(currentCycle.startDate).getTime()
  const cycleEndTime = currentCycle.endDate ? new Date(currentCycle.endDate).getTime() : Infinity

  const expenses = allExpenses.filter(tx => {
    const t = new Date(tx.date).getTime()
    return t >= cycleStartTime && t < cycleEndTime
  })

  const allPastExpenses = allExpenses.filter(tx => {
    const t = new Date(tx.date).getTime()
    return t < cycleStartTime
  })

  const currentIndex = cycles.findIndex(c => c.id === currentCycle.id)
  const isCurrentCycle = currentIndex === 0 || !currentCycle.endDate
  const previousCycle = currentIndex !== -1 && currentIndex < cycles.length - 1 ? cycles[currentIndex + 1] : null
  const previousExpenses = previousCycle ? allExpenses.filter(tx => {
    const t = new Date(tx.date).getTime()
    const pStart = new Date(previousCycle.startDate).getTime()
    const pEnd = previousCycle.endDate ? new Date(previousCycle.endDate).getTime() : Infinity
    return t >= pStart && t < pEnd
  }) : []

  // 5. Starting Balance Calculation (Snapshot + Transition Transactions)
  const calculateStartBalance = (cycleStartDateStr: string, allBalances: any[], txs: any[]) => {
    const cycleStartDate = new Date(cycleStartDateStr)
    const snapshot = allBalances
      .filter(b => new Date(b.date) <= cycleStartDate)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]

    if (!snapshot) return 0

    const snapDate = new Date(snapshot.date)
    const snapAmount = parseFloat(snapshot.amount) || 0

    const transitionTxSum = txs
      .filter(tx => {
        const txDate = new Date(tx.date)
        return txDate >= snapDate && txDate < cycleStartDate
      })
      .reduce((sum, tx) => sum + (parseFloat(tx.amount) || 0), 0)

    return snapAmount + transitionTxSum
  }

  const injectedStartBalance = calculateStartBalance(currentCycle.startDate, balances, allPastExpenses)

  // 6. Outflows, Inflows, and Current Running Balance
  let totalOut = 0
  let totalAnomalies = 0
  let totalIn = 0
  let netChange = 0

  for (const exp of expenses) {
    const amt = parseFloat(exp.amount) || 0
    netChange += amt
    if (amt < 0) {
      const absAmt = Math.abs(amt)
      totalOut += absAmt
      if (exp.is_anomaly) totalAnomalies += absAmt
    } else if (amt > 0) {
      totalIn += amt
    }
  }

  const cleanTotalOut = totalOut - totalAnomalies
  const cycleEndBalance = injectedStartBalance + netChange

  // 7. Calendar Days Elapsed & Total Cycle Days
  const start = new Date(currentCycle.startDate)
  const end = currentCycle.endDate ? new Date(currentCycle.endDate) : today
  const startUtc = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
  const endUtc = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate())
  const diffDays = Math.floor((endUtc - startUtc) / (1000 * 60 * 60 * 24))
  const daysElapsed = Math.max(1, diffDays + 1)

  const calculateTotalDays = () => {
    if (currentCycle.endDate) {
      const s = new Date(currentCycle.startDate)
      const e = new Date(currentCycle.endDate)
      const sUtc = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate())
      const eUtc = Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate())
      return Math.max(1, Math.round((eUtc - sUtc) / (1000 * 60 * 60 * 24)))
    }
    const completedCycles = (cycles || []).filter(c => c.endDate && c.startDate)
    if (completedCycles.length > 0) {
      const lengths = completedCycles.map(c => {
        const s = new Date(c.startDate)
        const e = new Date(c.endDate!)
        return Math.max(1, Math.round((Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate()) - Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate())) / 86400000))
      })
      const avgLen = Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length)
      return Math.max(daysElapsed, avgLen)
    }
    const s = new Date(currentCycle.startDate)
    const daysInMonth = new Date(s.getUTCFullYear(), s.getUTCMonth() + 1, 0).getUTCDate()
    return Math.max(daysElapsed, daysInMonth)
  }

  const totalDaysInCycle = calculateTotalDays()

  // 8. Empirical Mathematical Projection Simulation
  const pastForProjection = allPastExpenses.length > 0 ? allPastExpenses : previousExpenses
  const targetMonthlySpend = parseFloat(profile.target_monthly_spend) || 1500

  const expertProjection = runEmpiricalProjection({
    pastExpenses: pastForProjection,
    currentExpenses: expenses,
    currentCycle,
    today,
    daysElapsed,
    totalDaysInCycle,
    overrides,
    halfLifeDays,
    targetMonthlySpend,
    startingBalance: injectedStartBalance,
    dismissedMerchants
  })

  const projectedTotalOut = isCurrentCycle ? expertProjection.projectedTotalSpend : totalOut
  const projectedTotalIn = isCurrentCycle ? expertProjection.projectedTotalInflow : totalIn
  const projectedSurplus = projectedTotalIn - projectedTotalOut
  const estimatedFinalBalance = isCurrentCycle 
    ? (injectedStartBalance + projectedTotalIn - projectedTotalOut) 
    : cycleEndBalance

  // 9. Velocity
  const timeProgress = Math.min(1, daysElapsed / totalDaysInCycle)
  const baseIncome = currentCycle.paycheckAmount > 0 ? currentCycle.paycheckAmount : 500
  const spendProgress = baseIncome > 0 ? totalOut / baseIncome : 0
  const velocity = timeProgress > 0 ? spendProgress / timeProgress : 0

  const safeDailyBurn = expertProjection.blendedDailyBurn || (daysElapsed > 0 ? parseFloat((cleanTotalOut / daysElapsed).toFixed(2)) : 0)

  // 10. Category Breakdown
  const categoriesDetailed = categories.map(cat => {
    const spent = expenses
      .filter(exp => exp.category_id === cat.id && parseFloat(exp.amount) < 0)
      .reduce((sum, exp) => sum + Math.abs(parseFloat(exp.amount) || 0), 0)

    const budget = budgets.find(b => b.category_id?.toString() === cat.id.toString())
    const limit = budget ? parseFloat(budget.amount) : 0

    return {
      id: cat.id,
      name: cat.name,
      value: spent,
      limit,
      color: cat.color
    }
  })

  const spendingByCategory = categoriesDetailed
    .filter(c => c.value > 0)
    .map(c => ({ name: c.name, value: c.value }))

  const topExpenses = expenses
    .filter(e => parseFloat(e.amount) < 0)
    .sort((a, b) => parseFloat(a.amount) - parseFloat(b.amount))
    .slice(0, 10)
    .map(e => ({ date: e.date, merchant: e.merchant, amount: parseFloat(e.amount), category_id: e.category_id, is_anomaly: e.is_anomaly }))

  const recentExpenses = [...expenses]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 10)
    .map(e => ({ date: e.date, merchant: e.merchant, amount: parseFloat(e.amount), category_id: e.category_id, is_anomaly: e.is_anomaly }))

  // The same "safe per day" the dashboard shows
  const budgetSum = categoriesDetailed.filter(c => c.value > 0).reduce((sum, c) => sum + (c.limit || 0), 0)
  const safeDailySpend = buildCycleBriefing({
    expenses, totalOut, totalIn, cleanTotalOut, daysElapsed, totalDaysInCycle, velocity,
    projectedSurplus, estimatedFinalBalance,
    effectiveTargetSpend: budgetSum > 0 ? budgetSum : targetMonthlySpend,
    availableBalance: balances.length > 0 ? mainBalance(balances, allExpenses) : undefined,
    upcomingBills: (expertProjection.upcomingBills || []).map((b: any) => ({ date: b.dateStr, merchant: b.merchant, amount: b.amount })),
    currencySymbol: "", isCurrentCycle, startDate: new Date(currentCycle.startDate), today,
  }).safeDailySpend

  const result = {
    safeDailySpend,
    totalIn,
    totalOut,
    cleanTotalOut,
    injectedStartBalance,
    currentBalance: cycleEndBalance,
    velocity,
    daysElapsed,
    totalDaysInCycle,
    dailyVariableBurn: safeDailyBurn,
    currentDailyVariableBurn: expertProjection.currentDailyVariableBurn || safeDailyBurn,
    spendingLimit: targetMonthlySpend,
    categories: spendingByCategory,
    categoriesDetailed,
    netDelta: totalIn - totalOut,
    topExpenses,
    recentExpenses,
    projectedSurplus,
    projectedEndBalance: estimatedFinalBalance,
    cycleStartDate: currentCycle.startDate,
    cycleEndDate: currentCycle.endDate
  }

  // Cache lightweight telemetry in memory (30s TTL)
  try {
    cache.set(cacheKey, result, 30 * 1000)
  } catch (e) {
    console.warn("Failed to set telemetry cache:", e)
  }

  return result
}

/**
 * Persists a condensed telemetry snapshot to profiles.cached_telemetry
 * to enable sub-millisecond lookups during bulk notification sweeps.
 */
export async function updateAndCacheUserTelemetry(
  supabase: SupabaseClient,
  userId: string,
  clientDateStr?: string
) {
  try {
    const telemetry = await calculateServerTelemetry(supabase, userId, clientDateStr)
    if (!telemetry) return null

    const cachedSnapshot = {
      velocity: telemetry.velocity || 1.0,
      daysElapsed: telemetry.daysElapsed || 1,
      totalDaysInCycle: telemetry.daysElapsed ? Math.max(telemetry.daysElapsed, 30) : 30,
      dailyVariableBurn: telemetry.dailyVariableBurn || 35.0,
      currentDailyVariableBurn: telemetry.currentDailyVariableBurn || telemetry.dailyVariableBurn || 35.0,
      projectedSurplus: telemetry.projectedSurplus !== undefined ? telemetry.projectedSurplus : telemetry.netDelta,
      projectedEndBalance: telemetry.projectedEndBalance !== undefined ? telemetry.projectedEndBalance : (telemetry.currentBalance || 0),
      currentBalance: telemetry.currentBalance || 0,
      netDelta: telemetry.netDelta || 0,
      spendingLimit: telemetry.spendingLimit || 1500,
      totalIn: telemetry.totalIn || 0,
      totalOut: telemetry.totalOut || 0,
      cycleStartDate: telemetry.cycleStartDate,
      cycleEndDate: telemetry.cycleEndDate,
      lastUpdated: new Date().toISOString()
    }

    await supabase
      .from("profiles")
      .update({
        cached_telemetry: cachedSnapshot,
        updated_at: new Date().toISOString()
      })
      .eq("id", userId)

    return cachedSnapshot
  } catch (err) {
    console.error(`[Telemetry Cache] Error caching telemetry for ${userId}:`, err)
    return null
  }
}

/**
 * Retrieves precomputed telemetry from profiles.cached_telemetry.
 * Automatically invalidates if from a previous calendar day, older than 6 hours, or when forceFresh is requested.
 */
export async function getUserCachedTelemetry(
  supabase: SupabaseClient,
  userId: string,
  options?: { forceFresh?: boolean; clientDateStr?: string }
) {
  try {
    if (options?.forceFresh) {
      return await updateAndCacheUserTelemetry(supabase, userId, options.clientDateStr)
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("cached_telemetry")
      .eq("id", userId)
      .single()

    const cached = profile?.cached_telemetry as any

    if (cached && cached.lastUpdated && cached.cycleStartDate) {
      const todayDateStr = (options?.clientDateStr ? new Date(options.clientDateStr) : new Date()).toISOString().slice(0, 10)
      const lastUpdateDateStr = new Date(cached.lastUpdated).toISOString().slice(0, 10)
      const ageMs = Date.now() - new Date(cached.lastUpdated).getTime()

      // Cache is valid ONLY if updated TODAY on the same calendar day AND less than 6 hours old
      if (lastUpdateDateStr === todayDateStr && ageMs < 6 * 60 * 60 * 1000) {
        return cached
      }
    }

    // Refresh and persist if missing, stale, or from a previous calendar day
    return await updateAndCacheUserTelemetry(supabase, userId, options?.clientDateStr)
  } catch (err) {
    console.error(`[Telemetry Lookup] Error reading cached telemetry for ${userId}:`, err)
    return await calculateServerTelemetry(supabase, userId, options?.clientDateStr)
  }
}


