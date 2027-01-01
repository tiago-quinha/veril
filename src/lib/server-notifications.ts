import { voiceFor } from "@/lib/voice"
import { recordAlert, wasSentRecently } from "@/lib/alert-log"
import { morningOutlook } from "./outlook-message"
import { SupabaseClient } from "@supabase/supabase-js"
import { sendPushToUser, PushNotificationPayload } from "@/lib/web-push"
import { calculateServerTelemetry, getUserCachedTelemetry } from "@/lib/server-telemetry"
import { getCycles } from "@/lib/cycles"

async function readAlertLog(supabaseAdmin: SupabaseClient, userId: string) {
  return supabaseAdmin.from("profiles").select("notification_preferences").eq("id", userId).maybeSingle()
}

/** False while the same alert was already sent in the last 18 hours. */
export async function canSendAlert(supabaseAdmin: SupabaseClient, userId: string, alertKey: string): Promise<boolean> {
  const { data, error } = await readAlertLog(supabaseAdmin, userId)
  if (error) {
    // Without memory of what was sent, silence is better than repeating the same alert all day
    console.error("[Notifications] could not read sent alerts:", error.message)
    return false
  }
  return !wasSentRecently(data?.notification_preferences, alertKey)
}

export async function markAlertSent(supabaseAdmin: SupabaseClient, userId: string, alertKey: string): Promise<void> {
  const { data, error: readError } = await readAlertLog(supabaseAdmin, userId)
  const error = readError ?? (await supabaseAdmin
    .from("profiles")
    .update({ notification_preferences: recordAlert(data?.notification_preferences, alertKey) })
    .eq("id", userId)).error
  if (error) console.error("[Notifications] could not record a sent alert:", error.message)
}

async function shouldSendAlert(supabaseAdmin: SupabaseClient, userId: string, alertKey: string): Promise<boolean> {
  const allowed = await canSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return false
  await markAlertSent(supabaseAdmin, userId, alertKey)
  return true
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
  const alertKey = `payday_${new Date().toISOString().slice(0, 10)}`
  const allowed = await shouldSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return
  const { t: tr, dec } = await voiceFor(supabaseAdmin, userId)

  const telemetry = await getUserCachedTelemetry(supabaseAdmin, userId, { forceFresh: true })
  const safeDailySpend = telemetry?.safeDailySpend
  const perDay = typeof safeDailySpend === "number" ? tr(" You can spend {0}{1} a day until the next one.", { "0": currencySymbol, "1": dec(safeDailySpend, 2) }) : ""

  return await sendPushToUser(supabaseAdmin, userId, {
    title: tr("Payday Logged · Cycle Reset"),
    body: tr("+{0}{1} captured.{2}", { "0": currencySymbol, "1": dec(Math.abs(amount), 2), "2": perDay }),
    url: `/dashboard`,
    data: {
      type: "payday",
      amount,
      safeDailySpend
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
    // The same figures the Budgets page shows: this pay cycle, with money paid back taken off
    const [telemetry, { data: category }] = await Promise.all([
      calculateServerTelemetry(supabaseAdmin, userId),
      supabaseAdmin.from("categories").select("name").eq("id", categoryId).maybeSingle(),
    ])
    const figures = (telemetry?.categoriesDetailed ?? []).find((c: any) => String(c.id) === String(categoryId))
    const budgetLimit = Number(figures?.limit) || 0
    if (budgetLimit <= 0) return

    const totalSpent = Number(figures?.value) || 0
    const pct = Math.round((totalSpent / budgetLimit) * 100)

    if (pct < 85) return

    const catName = category?.name || ""
    const isOver = pct >= 100
    const alertKey = `budget_${categoryId}_${isOver ? '100' : '85'}_${telemetry.cycleStartDate}`

    const allowed = await shouldSendAlert(supabaseAdmin, userId, alertKey)
    if (!allowed) return
    const { t: tr, dec } = await voiceFor(supabaseAdmin, userId)

    return await sendPushToUser(supabaseAdmin, userId, {
      title: isOver ? tr("Budget Exceeded · {0} at {1}%", { "0": catName, "1": pct }) : tr("Budget Alert · {0} at {1}%", { "0": catName, "1": pct }),
      body: tr("{0}{1} spent of {2}{3} limit. Tap to review.", { "0": currencySymbol, "1": dec(totalSpent, 2), "2": currencySymbol, "3": dec(budgetLimit, 2) }),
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
  const { t: tr, dec } = await voiceFor(supabaseAdmin, userId)

  return await sendPushToUser(supabaseAdmin, userId, {
    title: tr("Radar Alert · {0} Due in {1}d", { "0": cleanMerchant, "1": daysUntilDue }),
    body: tr("Upcoming charge of {0}{1} detected on your active cycle timeline.", { "0": currencySymbol, "1": dec(Math.abs(amount), 2) }),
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
  const { t: tr, dec } = await voiceFor(supabaseAdmin, userId)

  const pctAbove = Math.round((velocity - 1.0) * 100)

  return await sendPushToUser(supabaseAdmin, userId, {
    title: tr("Velocity Alert · {0}x Burn Rate", { "0": dec(velocity, 2) }),
    body: tr("Current cycle spending burn rate is trending +{0}% above normal baseline.", { "0": pctAbove }),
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
  currencySymbol: string = "€"
) {
  const alertKey = `morning_outlook_${new Date().toISOString().slice(0, 10)}`
  const allowed = await canSendAlert(supabaseAdmin, userId, alertKey)
  if (!allowed) return

  const telemetry: any = await getUserCachedTelemetry(supabaseAdmin, userId, { forceFresh: true })
  const { data: userProfile } = await supabaseAdmin.from("profiles").select("timezone").eq("id", userId).maybeSingle()
  const voice = await voiceFor(supabaseAdmin, userId)
  const outlook = morningOutlook(telemetry, currencySymbol, userProfile?.timezone || "Europe/Lisbon", new Date(), voice)
  // Nothing to say yet: better silent than a made-up figure
  if (outlook.safeDailySpend === null) return

  const { title, body, safeDailySpend, projectedClose, fullDate } = outlook

  const pushRes = await sendPushToUser(supabaseAdmin, userId, {
    title,
    body,
    url: `/dashboard`,
    data: {
      type: "morning_outlook",
      safeDailySpend,
      projectedClose,
      velocity: telemetry.velocity,
      daysElapsed: telemetry.daysElapsed,
      fullDate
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
  const { t: tr, dec } = await voiceFor(supabaseAdmin, userId)

  const isSurplus = projectedSurplus > 0

  return await sendPushToUser(supabaseAdmin, userId, {
    title: isSurplus ? tr("Cycle Closing · +{0}{1} Surplus", { "0": currencySymbol, "1": dec(projectedSurplus, 2) }) : tr("Cycle Closing · Final Pace Review"),
    body: isSurplus 
      ? tr("You finished this cycle under budget. Tap to review savings & transfer surplus to investments.")
      : tr("Cycle is closing soon. Tap to review final numbers before next payday."),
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
  const { t: tr, dec } = await voiceFor(supabaseAdmin, userId)

  const isGain = change24h > 0
  const emoji = isGain ? "📈" : "📉"
  const currencySymbol = currency === "USD" ? "$" : currency === "GBP" ? "£" : "€"
  const valDisplay = holdingValuation !== undefined && holdingValuation > 0
    ? `${currencySymbol}${dec(holdingValuation, 2)}`
    : `${currencySymbol}${dec(currentPrice, 2)}`

  const title = `${emoji} ${cleanSymbol} ${isGain ? '+' : ''}${dec(change24h, 1)}% · ${valDisplay}`
  const body = tr(isGain ? "Up {0}% in 24 hours. Price: {1}." : "Down {0}% in 24 hours. Price: {1}.", { "0": dec(absChange, 1), "1": `${currencySymbol}${dec(currentPrice, 2)}` })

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
  const { t: tr, dec } = await voiceFor(supabaseAdmin, userId)

  return await sendPushToUser(supabaseAdmin, userId, {
    title: tr("📈 Portfolio Milestone · {0}{1} ATH", { "0": currencySymbol, "1": dec(newTotalValuation, 0) }),
    body: tr("Your total investment portfolio reached a new all-time high of {0}{1}.", { "0": currencySymbol, "1": dec(newTotalValuation, 0) }),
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
  const { t: tr, dec } = await voiceFor(supabaseAdmin, userId)

  const isGain = dayChangeAmount >= 0
  const emoji = isGain ? "📈" : "📉"
  const sign = isGain ? "+" : "-"
  const absChange = Math.abs(dayChangeAmount)
  const absPct = Math.abs(dayChangePercent)

  const title = `${emoji} ${tr("Your portfolio today")} · ${sign}${currencySymbol}${dec(absChange, 2)} (${sign}${dec(absPct, 1)}%)`
  
  let body = tr("Total: {0}.", { "0": `${currencySymbol}${dec(totalValuation, 2)}` })
  if (topMover && topMover.symbol) {
    const moverSign = topMover.change24h >= 0 ? "+" : ""
    body += " " + tr("Biggest move: {0} ({1}%).", { "0": topMover.symbol.toUpperCase(), "1": `${moverSign}${dec(topMover.change24h, 1)}` })
  }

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
  const { t: tr, dec } = await voiceFor(supabaseAdmin, userId)

  const currencySymbol = currency === "USD" ? "$" : currency === "GBP" ? "£" : "€"
  const changeStr = typeof change24h === "number" ? ` ${change24h >= 0 ? '+' : ''}${dec(change24h, 1)}%` : ""
  const title = `📰 ${cleanSymbol}${changeStr} · ${cleanHeadline}`
  
  let body = summary
  if (holdingValuation && holdingValuation > 0) {
    body += " · " + tr("Yours: {0}", { "0": `${currencySymbol}${dec(holdingValuation, 2)}` })
  }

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
  const { t: tr, dec } = await voiceFor(supabaseAdmin, userId)

  const isGain = dayChangeAmount >= 0
  const emoji = isGain ? "📈" : "📉"
  const sign = isGain ? "+" : "-"
  const absChange = Math.abs(dayChangeAmount)
  const absPct = Math.abs(dayChangePercent)

  const title = `${emoji} ${tr("Your portfolio at midday")} · ${sign}${currencySymbol}${dec(absChange, 2)} (${sign}${dec(absPct, 1)}%)`
  let body = tr("Total: {0}.", { "0": `${currencySymbol}${dec(totalValuation, 2)}` })
  if (topMover && topMover.symbol) {
    const moverSign = topMover.change24h >= 0 ? "+" : ""
    body += " " + tr("Biggest move: {0} ({1}%).", { "0": topMover.symbol.toUpperCase(), "1": `${moverSign}${dec(topMover.change24h, 1)}` })
  }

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
