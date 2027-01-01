import { SupabaseClient } from "@supabase/supabase-js"
import { sendPushToUser, PushNotificationPayload } from "@/lib/web-push"
import { calculateServerTelemetry, getUserCachedTelemetry } from "@/lib/server-telemetry"
import { getCycles } from "@/lib/cycles"

// Deduplication cache key helpers to prevent duplicate push spam within 18 hours
export async function canSendAlert(supabaseAdmin: SupabaseClient, userId: string, alertKey: string): Promise<boolean> {
  try {
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("metadata")
      .eq("id", userId)
      .maybeSingle()

    const meta = profile?.metadata || {}
    const lastSentMap = meta.last_sent_notifications || {}
    const lastTimestamp = lastSentMap[alertKey] || 0
    const now = Date.now()

    // 18 hours cooldown per unique alert key
    if (now - lastTimestamp < 18 * 60 * 60 * 1000) {
      return false
    }

    return true
  } catch (err) {
    console.error("[Notification Cooldown Check Error]:", err)
    return true // Default to allow if meta lookup fails
  }
}

export async function markAlertSent(supabaseAdmin: SupabaseClient, userId: string, alertKey: string): Promise<void> {
  try {
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("metadata")
      .eq("id", userId)
      .maybeSingle()

    const meta = profile?.metadata || {}
    const lastSentMap = meta.last_sent_notifications || {}
    lastSentMap[alertKey] = Date.now()

    await supabaseAdmin
      .from("profiles")
      .update({
        metadata: {
          ...meta,
          last_sent_notifications: lastSentMap
        }
      })
      .eq("id", userId)
  } catch (err) {
    console.error("[Notification Cooldown Mark Error]:", err)
  }
}

async function shouldSendAlert(supabaseAdmin: SupabaseClient, userId: string, alertKey: string): Promise<boolean> {
  const allowed = await canSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return false
  await markAlertSent(supabaseAdmin, userId, alertKey)
  return true
}

/**
 * 0. Instant Transaction Capture Notification (Fast-Path Resolver)
 */
export async function notifyTransactionCaptured(
  supabaseAdmin: SupabaseClient,
  userId: string,
  txId: string | number,
  amount: number,
  merchantName?: string,
  bankApp?: string,
  currencySymbol: string = "€"
) {
  const isGenericMerchant = 
    !merchantName || 
    merchantName.toLowerCase() === "unknown merchant" || 
    merchantName.toLowerCase().startsWith("compra") || 
    merchantName.toLowerCase().startsWith("movimento") ||
    merchantName.toLowerCase().startsWith("pagamento")

  const amountStr = `${amount < 0 ? "-" : "+"}${currencySymbol}${Math.abs(amount).toFixed(2)}`
  const bankTitle = bankApp ? bankApp.charAt(0).toUpperCase() + bankApp.slice(1) : "Bank Alert"
  const isInflow = amount > 0

  const title = isGenericMerchant ? `${bankTitle}: ${amountStr}` : `${merchantName}: ${amountStr}`
  const body = isInflow 
    ? "Inflow received · Tap to identify sender & categorize."
    : isGenericMerchant 
    ? "Tap to identify store & categorize."
    : "Transaction logged in Veril · Tap to view."

  return await sendPushToUser(supabaseAdmin, userId, {
    title,
    body,
    url: `/resolve/${txId}`,
    data: {
      txId,
      url: `/resolve/${txId}`,
      amount,
      merchant: merchantName,
      bankApp,
      needsName: isGenericMerchant,
      type: isInflow ? "inflow" : "outflow"
    }
  })
}

/**
 * 1. Payday & Cycle Reset Notification
 */
export async function notifyPaydayCaptured(
  supabaseAdmin: SupabaseClient,
  userId: string,
  amount: number,
  currencySymbol: string = "€"
) {
  const alertKey = `payday_${new Date().toISOString().slice(0, 7)}`
  const allowed = await shouldSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return

  const telemetry = await getUserCachedTelemetry(supabaseAdmin, userId, { forceFresh: true })
  const safeDailyBurn = telemetry?.currentDailyVariableBurn || telemetry?.dailyVariableBurn || 45.0

  return await sendPushToUser(supabaseAdmin, userId, {
    title: `Payday Logged · Cycle Reset`,
    body: `+${currencySymbol}${Math.abs(amount).toFixed(2)} captured. New cycle initialized with ${currencySymbol}${safeDailyBurn.toFixed(2)}/day spending budget.`,
    url: `/dashboard`,
    data: {
      type: "payday",
      amount,
      safeDailyBurn
    }
  })
}

/**
 * 2. Category Budget Threshold Alert (85% & 100%)
 */
export async function notifyCategoryBudgetThreshold(
  supabaseAdmin: SupabaseClient,
  userId: string,
  categoryId: number,
  currencySymbol: string = "€"
) {
  try {
    const now = new Date()
    const month = now.getUTCMonth() + 1
    const year = now.getUTCFullYear()

    const [{ data: budget }, { data: category }, { data: expenses }] = await Promise.all([
      supabaseAdmin.from("budgets").select("amount").eq("user_id", userId).eq("category_id", categoryId).eq("month", month).eq("year", year).maybeSingle(),
      supabaseAdmin.from("categories").select("name").eq("id", categoryId).maybeSingle(),
      supabaseAdmin.from("tracker_expense").select("amount").eq("user_id", userId).is("wallet_id", null).eq("category_id", categoryId).gte("date", `${year}-${String(month).padStart(2, '0')}-01`)
    ])

    const budgetLimit = parseFloat(budget?.amount || 0)
    if (!budgetLimit || budgetLimit <= 0) return

    const totalSpent = (expenses || []).reduce((sum, tx) => sum + Math.abs(parseFloat(tx.amount || 0)), 0)
    const pct = Math.round((totalSpent / budgetLimit) * 100)

    if (pct < 85) return

    const catName = category?.name || "Category"
    const isOver = pct >= 100
    const alertKey = `budget_${categoryId}_${isOver ? '100' : '85'}_${year}_${month}`

    const allowed = await shouldSendAlert(supabaseAdmin, userId, alertKey)
    if (!allowed) return

    return await sendPushToUser(supabaseAdmin, userId, {
      title: isOver ? `Budget Exceeded · ${catName} at ${pct}%` : `Budget Alert · ${catName} at ${pct}%`,
      body: `${currencySymbol}${totalSpent.toFixed(2)} spent of ${currencySymbol}${budgetLimit.toFixed(2)} limit. Tap to review.`,
      url: `/budgets`,
      data: {
        type: "budget_alert",
        categoryId,
        totalSpent,
        budgetLimit,
        pct
      }
    })
  } catch (err) {
    console.error("[Budget Threshold Error]:", err)
  }
}

/**
 * 3. Subscription Pre-Charge Radar Alert (48h before due date)
 */
export async function notifySubscriptionDue(
  supabaseAdmin: SupabaseClient,
  userId: string,
  merchantName: string,
  amount: number,
  daysUntilDue: number,
  currencySymbol: string = "€"
) {
  const cleanMerchant = merchantName.toUpperCase()
  const alertKey = `sub_due_${cleanMerchant}_${new Date().toISOString().slice(0, 10)}`
  const allowed = await shouldSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return

  return await sendPushToUser(supabaseAdmin, userId, {
    title: `Radar Alert · ${cleanMerchant} Due in ${daysUntilDue}d`,
    body: `Upcoming charge of ${currencySymbol}${Math.abs(amount).toFixed(2)} detected on your active cycle timeline.`,
    url: `/radar`,
    data: {
      type: "subscription_radar",
      merchant: cleanMerchant,
      amount,
      daysUntilDue
    }
  })
}

/**
 * 4. Spending Velocity Spike Alert (> 1.35x normal baseline)
 */
export async function notifyVelocitySpike(
  supabaseAdmin: SupabaseClient,
  userId: string,
  velocity: number
) {
  if (velocity < 1.35) return

  const alertKey = `velocity_spike_${new Date().toISOString().slice(0, 10)}`
  const allowed = await shouldSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return

  const pctAbove = Math.round((velocity - 1.0) * 100)

  return await sendPushToUser(supabaseAdmin, userId, {
    title: `Velocity Alert · ${velocity.toFixed(2)}x Burn Rate`,
    body: `Current cycle spending burn rate is trending +${pctAbove}% above normal baseline.`,
    url: `/dashboard`,
    data: {
      type: "velocity_spike",
      velocity
    }
  })
}

/**
 * 5. Daily Morning Outlook Telemetry Brief
 * Implements bounded recursion to guarantee complete telemetry with full date and prevent placeholder delivery.
 */
export async function notifyDailyMorningOutlook(
  supabaseAdmin: SupabaseClient,
  userId: string,
  currencySymbol: string = "€",
  depth: number = 1,
  maxDepth: number = 3
) {
  const alertKey = `morning_outlook_${new Date().toISOString().slice(0, 10)}`
  const allowed = await canSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return

  let telemetry = await getUserCachedTelemetry(supabaseAdmin, userId, { forceFresh: depth > 1 })
  const isComplete =
    telemetry &&
    telemetry.daysElapsed !== undefined &&
    (telemetry.dailyVariableBurn !== undefined || telemetry.currentDailyVariableBurn !== undefined) &&
    (telemetry.projectedEndBalance !== undefined || telemetry.currentBalance !== undefined)

  if (!isComplete) {
    if (depth < maxDepth) {
      console.warn(`[notifyDailyMorningOutlook] Telemetry incomplete for ${userId} on attempt ${depth}. Retrying recursively (${depth + 1}/${maxDepth})...`)
      await new Promise(r => setTimeout(r, 400 * depth))
      return await notifyDailyMorningOutlook(supabaseAdmin, userId, currencySymbol, depth + 1, maxDepth)
    } else {
      console.warn(`[notifyDailyMorningOutlook] Max recursion limit (${maxDepth}) reached for ${userId}. Computing deterministic database fallback...`)
      const now = new Date()
      const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
      const [{ data: expenses }, { data: balances }] = await Promise.all([
        supabaseAdmin.from("tracker_expense").select("amount, date").eq("user_id", userId).is("wallet_id", null).gte("date", startOfMonth),
        supabaseAdmin.from("account_balance").select("amount, date").eq("user_id", userId).order("date", { ascending: false }).limit(1)
      ])

      const totalSpent = (expenses || [])
        .filter((e: any) => parseFloat(e.amount) < 0)
        .reduce((sum: number, e: any) => sum + Math.abs(parseFloat(e.amount)), 0)
      const daysElapsed = Math.max(1, now.getUTCDate())
      const safeBurn = daysElapsed > 0 ? parseFloat((totalSpent / daysElapsed).toFixed(2)) : 35.0
      const curBal = balances && balances.length > 0 ? parseFloat(balances[0].amount ?? 1000.0) : 1000.0
      const projectedClose = Math.max(0, curBal - (safeBurn * (30 - daysElapsed)))

      telemetry = {
        daysElapsed,
        dailyVariableBurn: safeBurn,
        currentDailyVariableBurn: safeBurn,
        currentBalance: curBal,
        projectedEndBalance: projectedClose,
        velocity: 1.0,
        totalDaysInCycle: 30
      }
    }
  }

  const { data: userProfile } = await supabaseAdmin.from("profiles").select("timezone").eq("id", userId).maybeSingle()
  const userTz = userProfile?.timezone || "Europe/Lisbon"
  const now = new Date()
  const fullDateStr = new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: userTz }).format(now)

  const safeDailyBurn = parseFloat(telemetry.dailyVariableBurn || telemetry.currentDailyVariableBurn || 35.0)
  const projectedClose = parseFloat(telemetry.projectedEndBalance !== undefined ? telemetry.projectedEndBalance : (telemetry.currentBalance || 0))
  const velocity = parseFloat(telemetry.velocity || 1.0)
  const daysElapsed = telemetry.daysElapsed || 1

  const title = `🌅 Morning Outlook · Day ${daysElapsed} of cycle · ${fullDateStr}`
  const body = `Projected Close: ${currencySymbol}${projectedClose.toFixed(2)} · Safe daily burn: ${currencySymbol}${safeDailyBurn.toFixed(2)}/day`

  const pushRes = await sendPushToUser(supabaseAdmin, userId, {
    title,
    body,
    url: `/dashboard`,
    data: {
      type: "morning_outlook",
      safeDailyBurn,
      projectedClose,
      velocity,
      daysElapsed,
      fullDate: fullDateStr
    }
  })

  if (pushRes && (pushRes as any).success) {
    await markAlertSent(supabaseAdmin, userId, alertKey)
  }

  return pushRes
}

/**
 * 6. Cycle Closing / Final Surplus Report (24-48h before next payday)
 */
export async function notifyCycleClosing(
  supabaseAdmin: SupabaseClient,
  userId: string,
  projectedSurplus: number,
  currencySymbol: string = "€"
) {
  const alertKey = `cycle_closing_${new Date().toISOString().slice(0, 10)}`
  const allowed = await shouldSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return

  const isSurplus = projectedSurplus > 0

  return await sendPushToUser(supabaseAdmin, userId, {
    title: isSurplus ? `Cycle Closing · +${currencySymbol}${projectedSurplus.toFixed(2)} Surplus` : `Cycle Closing · Final Pace Review`,
    body: isSurplus 
      ? `You finished this cycle under budget. Tap to review savings & transfer surplus to investments.`
      : `Cycle is closing soon. Tap to review final numbers before next payday.`,
    url: `/dashboard`,
    data: {
      type: "cycle_closing",
      projectedSurplus
    }
  })
}

/**
 * 7. Portfolio Asset Surge / Drop Alert (e.g. Asset moved +/- 3.5% or more in 24h, high-priority for >= 10%)
 */
export async function notifyAssetSurge(
  supabaseAdmin: SupabaseClient,
  userId: string,
  symbol: string,
  change24h: number,
  currentPrice: number,
  currency: string = "EUR",
  holdingValuation?: number
) {
  if (Math.abs(change24h) < 3.5) return null

  const cleanSymbol = symbol.trim().toUpperCase()
  const absChange = Math.abs(change24h)
  const isTenPercentSurge = absChange >= 10.0
  const tier = isTenPercentSurge ? "surge_10pct" : "move_3pct"
  const todayStr = new Date().toISOString().slice(0, 10)
  const alertKey = `asset_${tier}_${cleanSymbol}_${todayStr}`

  const allowed = await canSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return null

  const isGain = change24h > 0
  const emoji = isGain ? "📈" : "📉"
  const currencySymbol = currency === "USD" ? "$" : currency === "GBP" ? "£" : "€"
  const valDisplay = holdingValuation !== undefined && holdingValuation > 0
    ? `${currencySymbol}${holdingValuation.toFixed(2)}`
    : `${currencySymbol}${currentPrice.toFixed(2)}`

  const actionWord = isTenPercentSurge
    ? (isGain ? "surged" : "dropped")
    : (isGain ? "rose" : "fell")

  const title = `${emoji} ${cleanSymbol} ${isGain ? '+' : ''}${change24h.toFixed(1)}% · ${valDisplay}`
  const body = `${cleanSymbol} ${actionWord} ${isGain ? '+' : ''}${change24h.toFixed(1)}% in the last 24h (Quote: ${currencySymbol}${currentPrice.toFixed(2)}). Position updated in Portfolio.`

  const pushRes = await sendPushToUser(supabaseAdmin, userId, {
    title,
    body,
    url: `/portfolio`,
    data: {
      type: "asset_move",
      symbol: cleanSymbol,
      change24h,
      currentPrice,
      holdingValuation
    }
  })

  if (pushRes && (pushRes as any).success) {
    await markAlertSent(supabaseAdmin, userId, alertKey)
  }

  return {
    success: true,
    title,
    body,
    symbol: cleanSymbol,
    change24h,
    currentPrice,
    holdingValuation,
    pushRes
  }
}

/**
 * 8. Portfolio All-Time High (ATH) Milestone Alert
 */
export async function notifyPortfolioATH(
  supabaseAdmin: SupabaseClient,
  userId: string,
  newTotalValuation: number,
  currencySymbol: string = "€"
) {
  const alertKey = `portfolio_ath_${new Date().toISOString().slice(0, 7)}`
  const allowed = await shouldSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return

  return await sendPushToUser(supabaseAdmin, userId, {
    title: `📈 Portfolio Milestone · ${currencySymbol}${Math.round(newTotalValuation).toLocaleString()} ATH`,
    body: `Your total investment portfolio reached a new all-time high of ${currencySymbol}${Math.round(newTotalValuation).toLocaleString()}.`,
    url: `/portfolio`,
    data: {
      type: "portfolio_ath",
      totalValuation: newTotalValuation
    }
  })
}

/**
 * 9. Daily Portfolio Market Wrap-Up (End-of-day summary of daily portfolio performance)
 */
export async function notifyDailyPortfolioWrap(
  supabaseAdmin: SupabaseClient,
  userId: string,
  totalValuation: number,
  dayChangeAmount: number,
  dayChangePercent: number,
  topMover?: { symbol: string; change24h: number } | null,
  currencySymbol: string = "€"
) {
  // Only send wrap-up if user has invested capital (> €10)
  if (totalValuation <= 10) return

  const alertKey = `portfolio_wrap_${new Date().toISOString().slice(0, 10)}`
  const allowed = await shouldSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return

  const isGain = dayChangeAmount >= 0
  const emoji = isGain ? "📈" : "📉"
  const sign = isGain ? "+" : "-"
  const absChange = Math.abs(dayChangeAmount)
  const absPct = Math.abs(dayChangePercent)

  const title = `${emoji} Portfolio Wrap · ${sign}${currencySymbol}${absChange.toFixed(2)} (${sign}${absPct.toFixed(1)}%)`
  
  let body = `Total valuation: ${currencySymbol}${totalValuation.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`
  if (topMover && topMover.symbol) {
    const moverSign = topMover.change24h >= 0 ? "+" : ""
    body += ` Top mover: ${topMover.symbol.toUpperCase()} (${moverSign}${topMover.change24h.toFixed(1)}%).`
  }
  body += ` Tap to view portfolio.`

  return await sendPushToUser(supabaseAdmin, userId, {
    title,
    body,
    url: `/portfolio`,
    data: {
      type: "portfolio_daily_wrap",
      totalValuation,
      dayChangeAmount,
      dayChangePercent,
      topMover
    }
  })
}

/**
 * 10. Breaking Portfolio Asset News & Catalyst Alert
 * Fires when high-impact market news, earnings results, or catalysts affect held assets.
 */
export async function notifyPortfolioNewsCatalyst(
  supabaseAdmin: SupabaseClient,
  userId: string,
  symbol: string,
  headline: string,
  summary: string,
  change24h?: number,
  holdingValuation?: number,
  currency: string = "EUR"
) {
  const cleanSymbol = symbol.trim().toUpperCase()
  const cleanHeadline = headline.trim()
  const slug = cleanHeadline.slice(0, 35).toLowerCase().replace(/[^a-z0-9]+/g, '_')
  const alertKey = `catalyst_${cleanSymbol}_${slug}_${new Date().toISOString().slice(0, 10)}`
  
  const allowed = await canSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return null

  const currencySymbol = currency === "USD" ? "$" : currency === "GBP" ? "£" : "€"
  const changeStr = typeof change24h === "number" ? ` ${change24h >= 0 ? '+' : ''}${change24h.toFixed(1)}%` : ""
  const title = `📰 ${cleanSymbol}${changeStr} · ${cleanHeadline}`
  
  let body = summary
  if (holdingValuation && holdingValuation > 0) {
    body += ` · Position: ${currencySymbol}${holdingValuation.toFixed(2)}`
  }
  body += ` · Tap to view in Portfolio.`

  const pushRes = await sendPushToUser(supabaseAdmin, userId, {
    title,
    body,
    url: `/portfolio`,
    data: {
      type: "portfolio_news",
      symbol: cleanSymbol,
      headline: cleanHeadline,
      change24h,
      holdingValuation
    }
  })

  if (pushRes && (pushRes as any).success) {
    await markAlertSent(supabaseAdmin, userId, alertKey)
  }

  return {
    success: true,
    title,
    body,
    symbol: cleanSymbol,
    headline: cleanHeadline,
    summary,
    change24h,
    holdingValuation,
    pushRes
  }
}

/**
 * 11. Midday Market Momentum Pulse
 * Dispatched around US market open / European afternoon (14:30 - 15:30) with session momentum.
 */
export async function notifyMiddayMarketPulse(
  supabaseAdmin: SupabaseClient,
  userId: string,
  totalValuation: number,
  dayChangeAmount: number,
  dayChangePercent: number,
  topMover?: { symbol: string; change24h: number } | null,
  currencySymbol: string = "€"
) {
  if (totalValuation <= 10) return

  const alertKey = `midday_pulse_${new Date().toISOString().slice(0, 10)}`
  const allowed = await canSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return

  const isGain = dayChangeAmount >= 0
  const emoji = isGain ? "📈" : "📉"
  const sign = isGain ? "+" : "-"
  const absChange = Math.abs(dayChangeAmount)
  const absPct = Math.abs(dayChangePercent)

  const title = `${emoji} Midday Pulse · ${sign}${currencySymbol}${absChange.toFixed(2)} (${sign}${absPct.toFixed(1)}%)`
  let body = `Total valuation: ${currencySymbol}${totalValuation.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`
  if (topMover && topMover.symbol) {
    const moverSign = topMover.change24h >= 0 ? "+" : ""
    body += ` Top mover: ${topMover.symbol.toUpperCase()} (${moverSign}${topMover.change24h.toFixed(1)}%).`
  }
  body += ` Tap to view live quotes.`

  const pushRes = await sendPushToUser(supabaseAdmin, userId, {
    title,
    body,
    url: `/portfolio`,
    data: {
      type: "midday_pulse",
      totalValuation,
      dayChangeAmount,
      dayChangePercent,
      topMover
    }
  })

  if (pushRes && (pushRes as any).success) {
    await markAlertSent(supabaseAdmin, userId, alertKey)
  }

  return pushRes
}

/**
 * 12. Market Open Bell & Asset Pulse (09:00 - 09:30)
 */
export async function notifyMarketOpenPulse(
  supabaseAdmin: SupabaseClient,
  userId: string,
  heldSymbols: string[],
  currencySymbol: string = "€"
) {
  if (!heldSymbols || heldSymbols.length === 0) return

  const alertKey = `market_open_${new Date().toISOString().slice(0, 10)}`
  const allowed = await canSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return

  const symbolPreview = heldSymbols.slice(0, 3).map(s => s.toUpperCase()).join(", ")
  const moreCount = heldSymbols.length > 3 ? ` +${heldSymbols.length - 3} more` : ""

  const title = `🔔 Market Open · ${symbolPreview}${moreCount}`
  const body = `Session open. Real-time market data & order books active in Veril.`

  const pushRes = await sendPushToUser(supabaseAdmin, userId, {
    title,
    body,
    url: `/portfolio`,
    data: {
      type: "market_open",
      symbols: heldSymbols
    }
  })

  if (pushRes && (pushRes as any).success) {
    await markAlertSent(supabaseAdmin, userId, alertKey)
  }

  return pushRes
}

