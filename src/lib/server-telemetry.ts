import { SupabaseClient } from "@supabase/supabase-js"
import { computeCyclesFromExpenses } from "./cycles"
import { cache } from "./cache"
import { computeCycleNumbers } from "./cycle-numbers"
import { getCurrencySymbol } from "./format"
import { fetchAllUserExpenses } from "./supabase-queries"

/** One person's current cycle, loaded from the database. */
export async function loadCycleNumbers(supabase: SupabaseClient, userId: string, today: Date) {
  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("paycheck_keyword, paycheck_frequency, target_monthly_spend, decay_weight, projection_overrides, subscription_radar_preferences, currency")
    .eq("id", userId)
    .single()

  if (profileErr || !profile) {
    throw new Error(`Profile not found: ${profileErr?.message || "Unknown error"}`)
  }

  const [allTxRes, categoriesRes, budgetsRes, balancesRes] = await Promise.all([
    fetchAllUserExpenses(supabase, userId, { select: "*", ascending: false }),
    supabase.from("categories").select("*").eq("user_id", userId).order("name"),
    supabase.from("budgets").select("*").eq("user_id", userId),
    supabase.from("account_balance").select("*").eq("user_id", userId).order("date", { ascending: false })
  ])

  const allExpenses: any[] = allTxRes.data || []
  const categories: any[] = categoriesRes.data || []
  // Same cycles and same maths as the dashboard
  const cycles = computeCyclesFromExpenses(allExpenses, profile)
  if (cycles.length === 0) {
    cycles.push({
      id: "default-0",
      label: "Current cycle",
      startDate: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)).toISOString(),
      endDate: null,
      paycheckAmount: 0
    })
  }

  const currencySymbol = getCurrencySymbol(profile.currency)
  const numbers = computeCycleNumbers({
    allExpenses,
    cycles,
    balances: balancesRes.data || [],
    budgets: budgetsRes.data || [],
    categories,
    profile,
    today,
    currencySymbol,
  })

  return { numbers, currencySymbol }
}

export async function calculateServerTelemetry(supabase: SupabaseClient, userId: string, clientDateStr?: string) {
  const cacheKey = `telemetry:${userId}:${clientDateStr || 'now'}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const { numbers, currencySymbol } = await loadCycleNumbers(supabase, userId, clientDateStr ? new Date(clientDateStr) : new Date())
  const { expenses } = numbers

  const brief = (e: any) => ({ date: e.date, merchant: e.merchant, amount: parseFloat(e.amount), category_id: e.category_id, is_anomaly: e.is_anomaly })
  const topExpenses = expenses
    .filter(e => parseFloat(e.amount) < 0)
    .sort((a, b) => parseFloat(a.amount) - parseFloat(b.amount))
    .slice(0, 10)
    .map(brief)
  const recentExpenses = [...expenses]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 10)
    .map(brief)

  const result = {
    currency: currencySymbol,
    safeDailySpend: numbers.safeDailySpend,
    totalIn: numbers.totalIn,
    totalOut: numbers.totalOut,
    cleanTotalOut: numbers.cleanTotalOut,
    injectedStartBalance: numbers.injectedStartBalance,
    currentBalance: numbers.cycleEndBalance,
    hasBalance: numbers.currentBalance !== null,
    velocity: numbers.velocity,
    daysElapsed: numbers.daysElapsed,
    daysRemaining: numbers.daysRemaining,
    daysLeft: numbers.daysRemaining,
    totalDaysInCycle: numbers.totalDaysInCycle,
    dailyVariableBurn: numbers.dailyBurn,
    currentDailyVariableBurn: numbers.dailyBurn,
    spendingLimit: numbers.spendLimit,
    categories: numbers.spendingByCategory.filter(c => c.value > 0).map(c => ({ name: c.name, value: c.value })),
    categoriesDetailed: numbers.spendingByCategory,
    unclassifiedCount: numbers.unclassifiedCount,
    netDelta: numbers.totalIn - numbers.totalOut,
    topExpenses,
    recentExpenses,
    projectedSurplus: numbers.projectedSurplus,
    projectedEndBalance: numbers.projectedEndBalance,
    cycleStartDate: numbers.currentCycle.startDate,
    cycleEndDate: numbers.currentCycle.endDate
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
      velocity: telemetry.velocity,
      daysElapsed: telemetry.daysElapsed,
      totalDaysInCycle: telemetry.totalDaysInCycle,
      safeDailySpend: telemetry.safeDailySpend,
      dailyVariableBurn: telemetry.dailyVariableBurn,
      currentDailyVariableBurn: telemetry.currentDailyVariableBurn,
      projectedSurplus: telemetry.projectedSurplus,
      projectedEndBalance: telemetry.projectedEndBalance,
      currentBalance: telemetry.currentBalance,
      netDelta: telemetry.netDelta,
      spendingLimit: telemetry.spendingLimit,
      totalIn: telemetry.totalIn,
      totalOut: telemetry.totalOut,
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

    // Snapshots without a safe-to-spend figure predate the shared calculation
    if (cached && cached.lastUpdated && cached.cycleStartDate && typeof cached.safeDailySpend === "number") {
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


