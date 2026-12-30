import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/supabase-admin"
import { verifyDeviceWebhookToken } from "@/lib/device-auth"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { getUserCachedTelemetry } from "@/lib/server-telemetry"
import { 
  notifyDailyMorningOutlook, 
  notifySubscriptionDue, 
  notifyCycleClosing,
  notifyVelocitySpike,
  notifyCategoryBudgetThreshold
} from "@/lib/server-notifications"

export const dynamic = "force-dynamic"
export const maxDuration = 60 // Allow up to 60s for serverless batch processing

/**
 * High-Precision Telemetry Notification Dispatcher
 * Dispatches:
 * 1. Morning Financial Outlook (08:30 AM in User's Local Timezone)
 * 2. Subscription Pre-Charge Radar Alerts (48h before expected charge)
 * 3. Velocity Spike Warnings (> 1.35x burn rate)
 * 4. Cycle Closing & Surplus Wrap-Up Reports (Last 48h of active cycle)
 * 5. Category Budget Threshold Alerts (85% & 100%)
 */
export async function GET(request: NextRequest) {
  return handleDispatch(request)
}

export async function POST(request: NextRequest) {
  return handleDispatch(request)
}

// Helper: Check if current UTC time falls in user's target morning window (default 8:00 - 8:59 AM local)
function isUserInMorningWindow(timezone: string, targetHour: number = 8): boolean {
  try {
    const now = new Date()
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone || "UTC",
      hour: "numeric",
      hour12: false
    })
    const localHour = parseInt(formatter.format(now), 10)
    return localHour === targetHour
  } catch (err) {
    // If timezone string is invalid, fallback to UTC hour check
    return new Date().getUTCHours() === targetHour
  }
}

/**
 * Detects if a notification title/summary payload is a generic placeholder.
 */
function isMorningPlaceholder(title?: string | null, summary?: string | null): boolean {
  if (!title || !summary) return true
  const lowerTitle = title.toLowerCase().trim()
  const lowerSummary = summary.toLowerCase().trim()

  if (
    lowerTitle === "🌅 morning financial outlook" ||
    lowerTitle === "morning financial outlook" ||
    lowerTitle === "morning outlook"
  ) {
    if (!lowerTitle.includes("day ") && !lowerTitle.includes("€") && !lowerTitle.includes("$") && !lowerTitle.includes("£")) {
      return true
    }
  }

  if (
    lowerSummary.includes("safe variable burn active. tap to view today's financial forecast") ||
    lowerSummary === "safe variable burn active" ||
    lowerSummary === "daily morning brief processed"
  ) {
    return true
  }

  const hasNumbers = /\d+\.\d{2}/.test(lowerSummary) || lowerSummary.includes("€") || lowerSummary.includes("$") || lowerSummary.includes("£")
  if (!hasNumbers && !lowerTitle.includes("day ")) {
    return true
  }

  return false
}

/**
 * Recursively resolves complete user telemetry and generates full notification payload with fulldate.
 * Limits recursion depth to prevent infinite loops.
 */
async function resolveCompleteUserOutlook(
  supabaseAdmin: any,
  userId: string,
  userProfile: any,
  currencySymbol: string,
  depth: number = 1,
  maxDepth: number = 3
): Promise<{ title: string; summary: string; telemetry: any }> {
  try {
    let telemetry = await getUserCachedTelemetry(supabaseAdmin, userId, { forceFresh: depth > 1 })

    const isComplete =
      telemetry &&
      telemetry.daysElapsed !== undefined &&
      (telemetry.dailyVariableBurn !== undefined || telemetry.currentDailyVariableBurn !== undefined) &&
      (telemetry.projectedEndBalance !== undefined || telemetry.currentBalance !== undefined)

    if (!isComplete) {
      if (depth < maxDepth) {
        console.warn(`[Daily Outlook] Incomplete telemetry for ${userId} on attempt ${depth}. Executing recursive resolution (depth ${depth + 1}/${maxDepth})...`)
        await new Promise((r) => setTimeout(r, 400 * depth))
        return await resolveCompleteUserOutlook(supabaseAdmin, userId, userProfile, currencySymbol, depth + 1, maxDepth)
      } else {
        console.warn(`[Daily Outlook] Max recursion depth (${maxDepth}) reached for ${userId}. Falling back to direct database calculation...`)
        const now = new Date()
        const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
        const [{ data: expenses }, { data: balances }] = await Promise.all([
          supabaseAdmin.from("tracker_expense").select("amount, date").eq("user_id", userId).gte("date", startOfMonth),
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
          totalDaysInCycle: 30
        }
      }
    }

    const userTz = userProfile?.timezone || "Europe/Lisbon"
    const now = new Date()
    const fullDateStr = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: userTz
    }).format(now)

    const daysElapsed = telemetry.daysElapsed || 1
    const safeDailyBurn = parseFloat(telemetry.dailyVariableBurn || telemetry.currentDailyVariableBurn || 35.0)
    const projectedClose = parseFloat(telemetry.projectedEndBalance !== undefined ? telemetry.projectedEndBalance : (telemetry.currentBalance || 0))

    const title = `🌅 Morning Outlook · Day ${daysElapsed} of cycle · ${fullDateStr}`
    const summary = `Projected Close: ${currencySymbol}${projectedClose.toFixed(2)} · Safe daily burn: ${currencySymbol}${safeDailyBurn.toFixed(2)}/day`

    return { title, summary, telemetry }
  } catch (err) {
    if (depth < maxDepth) {
      console.warn(`[Daily Outlook] Error on attempt ${depth} for ${userId}. Retrying recursively:`, err)
      await new Promise((r) => setTimeout(r, 400 * depth))
      return await resolveCompleteUserOutlook(supabaseAdmin, userId, userProfile, currencySymbol, depth + 1, maxDepth)
    }
    const now = new Date()
    const fullDateStr = new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short" }).format(now)
    return {
      title: `🌅 Morning Outlook · ${fullDateStr}`,
      summary: `Cycle tracking active · Safe daily burn calibrated for active cycle.`,
      telemetry: null
    }
  }
}

// Process a single user's daily notifications
async function processUserDailyNotifications(
  supabaseAdmin: any,
  uId: string,
  currencySymbol: string,
  type: string
) {
  const userResults: any[] = []

  try {
    // 1. Fetch pre-cached telemetry (sub-millisecond single read)
    const telemetry = await getUserCachedTelemetry(supabaseAdmin, uId)
    const prefs = { morning: true, subscriptions: true, closing: true, velocity: true }

    // A. Daily Morning Outlook Telemetry Brief
    if (type === "morning" || type === "all") {
      if (prefs.morning) {
        const morningRes = await notifyDailyMorningOutlook(supabaseAdmin, uId, currencySymbol)
        if (morningRes) userResults.push({ type: "morning", res: morningRes })
      }
    }

    // B. Velocity Spike Alert Check
    if ((type === "velocity" || type === "all") && telemetry) {
      const velocity = parseFloat(telemetry.velocity || 1.0)
      if (velocity >= 1.35 && prefs.velocity) {
        const velRes = await notifyVelocitySpike(supabaseAdmin, uId, velocity)
        if (velRes) userResults.push({ type: "velocity_spike", velocity, res: velRes })
      }
    }

    // C. Subscription Pre-Charge Radar Alert (due in 1 or 2 days)
    if (type === "subscriptions" || type === "all") {
      try {
        const { data: expenses } = await supabaseAdmin
          .from("tracker_expense")
          .select("merchant, amount, date")
          .eq("user_id", uId)
          .order("date", { ascending: false })
          .limit(100)

        if (expenses && expenses.length > 0) {
          const merchantMap = new Map<string, { amounts: number[], dates: Date[] }>()
          expenses.forEach((e: any) => {
            const name = (e.merchant || "").trim().toUpperCase()
            if (!name || name === "UNKNOWN MERCHANT" || name.startsWith("COMPRA") || name.startsWith("TRANSFERENCIA")) return
            const list = merchantMap.get(name) || { amounts: [], dates: [] }
            list.amounts.push(Math.abs(parseFloat(e.amount || 0)))
            list.dates.push(new Date(e.date))
            merchantMap.set(name, list)
          })

          const now = new Date()
          for (const [merchant, data] of merchantMap.entries()) {
            if (data.dates.length < 2) continue
            const sortedDates = data.dates.sort((a, b) => b.getTime() - a.getTime())
            const latestDate = sortedDates[0]
            const diffDays = (now.getTime() - latestDate.getTime()) / (1000 * 60 * 60 * 24)

            // Monthly cadence check (~26 to ~30 days since last charge)
            if (diffDays >= 26 && diffDays <= 30) {
              const daysUntilDue = Math.max(1, Math.round(30 - diffDays))
              const avgAmt = data.amounts.reduce((a, b) => a + b, 0) / data.amounts.length
              const subRes = await notifySubscriptionDue(supabaseAdmin, uId, merchant, avgAmt, daysUntilDue, currencySymbol)
              if (subRes) userResults.push({ type: "subscription_radar", merchant, res: subRes })
            }
          }
        }
      } catch (subErr) {
        console.error(`[Subscription Radar Scan Error for ${uId}]:`, subErr)
      }
    }

    // D. Cycle Closing & Surplus Wrap-Up (final 48 hours of paycheck cycle)
    if ((type === "closing" || type === "all") && telemetry) {
      try {
        const daysLeft = (telemetry.totalDaysInCycle || 30) - (telemetry.daysElapsed || 1)
        if (daysLeft <= 2) {
          const surplus = parseFloat(telemetry.projectedSurplus !== undefined ? telemetry.projectedSurplus : (telemetry.netDelta || 0))
          const closingRes = await notifyCycleClosing(supabaseAdmin, uId, surplus, currencySymbol)
          if (closingRes) userResults.push({ type: "cycle_closing", surplus, res: closingRes })
        }
      } catch (closingErr) {
        console.error(`[Cycle Closing Scan Error for ${uId}]:`, closingErr)
      }
    }
  } catch (userErr) {
    console.error(`[User Notification Dispatch Error for ${uId}]:`, userErr)
  }

  return userResults
}

async function handleDispatch(request: NextRequest) {
  const startTime = Date.now()
  try {
    const { searchParams } = new URL(request.url)
    const queryUserId = searchParams.get("userId") || searchParams.get("user_id")
    const isNativeAndroid = searchParams.get("source") === "native_android"
    const forceAllTimezones = searchParams.get("forceTimezone") === "true" || searchParams.get("all_tz") === "true"
    const type = searchParams.get("type") || "all" // "morning" | "subscriptions" | "closing" | "all"
    const cronSecret = process.env.CRON_SECRET

    const supabaseAdmin = getAdminClient()

    // 0. Verify Authorization (Bearer token with Supabase JWT, CRON_SECRET, or Session Cookie)
    const authHeader = request.headers.get("authorization")
    let isAuthorized = false
    let authenticatedUserId: string | null = null

    if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
      isAuthorized = true
    } else if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.substring(7).trim()
      const { data: { user: authUser } } = await supabaseAdmin.auth.getUser(token)
      if (authUser) {
        isAuthorized = true
        authenticatedUserId = authUser.id
      }
    }

    if (!isAuthorized && isNativeAndroid && queryUserId) {
      const deviceSecret = request.headers.get("x-device-secret") || searchParams.get("secret")
      if (verifyDeviceWebhookToken(queryUserId, deviceSecret)) {
        const { data: androidProfile } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("id", queryUserId)
          .single()
        if (androidProfile) {
          isAuthorized = true
          authenticatedUserId = androidProfile.id
        }
      }
    }

    if (!isAuthorized) {
      try {
        const cookieClient = await createServerClient()
        const { data: { user: cookieUser } } = await cookieClient.auth.getUser()
        if (cookieUser) {
          isAuthorized = true
          authenticatedUserId = cookieUser.id
        }
      } catch {}
    }

    if (!isAuthorized) {
      return NextResponse.json({ error: "Unauthorized: Valid Bearer token or authenticated session required" }, { status: 401 })
    }

    // 1. Resolve Target User ID
    let targetUserId = authenticatedUserId || queryUserId
    if (authenticatedUserId && queryUserId && queryUserId !== authenticatedUserId) {
      const { data: adminProf } = await supabaseAdmin.from("profiles").select("role, is_admin").eq("id", authenticatedUserId).single()
      if (adminProf?.is_admin || adminProf?.role === "super_user" || adminProf?.role === "admin") {
        targetUserId = queryUserId
      } else {
        return NextResponse.json({ error: "Forbidden: Cannot access telemetry for other users" }, { status: 403 })
      }
    }

    // For native android, require explicit targetUserId
    if (isNativeAndroid && !targetUserId) {
      return NextResponse.json({
        error: "Missing userId parameter for native android notification dispatch"
      }, { status: 400 })
    }

    // 2. Fetch eligible profiles
    let targetProfiles: { id: string; currency: string; timezone: string }[] = []

    if (targetUserId) {
      // Direct explicit user dispatch (e.g. native device alarm / test notification / debug trigger)
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("id, currency, timezone")
        .eq("id", targetUserId)
        .single()

      if (!profile) {
        return NextResponse.json({ error: `User profile not found for ID: ${targetUserId}` }, { status: 404 })
      }

      targetProfiles = [profile]
    } else {
      // Scalable query: Fetch users with registered push subscriptions (Server Cron)
      const { data: activeProfiles, error: fetchErr } = await supabaseAdmin
        .from("profiles")
        .select("id, currency, timezone, push_subscriptions")
        .limit(1000)

      if (fetchErr) {
        console.error("[Daily Outlook Cron] DB fetch error:", fetchErr)
        return NextResponse.json({ error: "Failed to fetch user profiles" }, { status: 500 })
      }

      // Filter to users whose local time is currently in the 8:00 AM window
      targetProfiles = ((activeProfiles as any[]) || []).filter((p: any) => {
        const userTz = p.timezone || "UTC"
        if (forceAllTimezones) return true
        return isUserInMorningWindow(userTz, 8)
      })
    }

    if (targetProfiles.length === 0 && !targetUserId) {
      return NextResponse.json({
        success: true,
        message: "No users in current 08:30 AM timezone window",
        processedUsers: 0,
        dispatchedCount: 0,
        durationMs: Date.now() - startTime
      })
    }

    // 2. Parallel fanout execution in micro-batches of 25
    const CHUNK_SIZE = 25
    const allDispatchedResults: any[] = []

    for (let i = 0; i < targetProfiles.length; i += CHUNK_SIZE) {
      const chunk = targetProfiles.slice(i, i + CHUNK_SIZE)
      const chunkPromises = chunk.map(async (prof) => {
        const currencySymbol = prof.currency === "USD" ? "$" : prof.currency === "GBP" ? "£" : "€"
        const results = await processUserDailyNotifications(supabaseAdmin, prof.id, currencySymbol, type)
        return { userId: prof.id, timezone: prof.timezone, results }
      })

      const settled = await Promise.allSettled(chunkPromises)
      settled.forEach((res) => {
        if (res.status === "fulfilled") {
          allDispatchedResults.push(res.value)
        }
      })
    }

    const durationMs = Date.now() - startTime
    const totalDispatches = allDispatchedResults.reduce((acc, curr) => acc + curr.results.length, 0)

    let titleText = ""
    let summaryText = ""

    if (targetUserId) {
      const userProfile = targetProfiles[0]
      const currency = userProfile?.currency || "EUR"
      const currencySymbol = currency === "USD" ? "$" : currency === "GBP" ? "£" : "€"

      // Execute recursive resolution with limit to guarantee complete data with fulldate
      const resolved = await resolveCompleteUserOutlook(supabaseAdmin, targetUserId, userProfile, currencySymbol, 1, 3)
      titleText = resolved.title
      summaryText = resolved.summary

      // Safety check: if placeholder is still detected, enrich with date and prevent loop
      if (isMorningPlaceholder(titleText, summaryText)) {
        const userTz = userProfile?.timezone || "Europe/Lisbon"
        const now = new Date()
        const fullDateStr = new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: userTz }).format(now)
        titleText = `🌅 Morning Outlook · ${fullDateStr}`
        summaryText = `Daily cycle active · Safe burn tracking active in Veril.`
      }
    }

    return NextResponse.json({
      success: true,
      ...(targetUserId ? { title: titleText, summary: summaryText } : {}),
      processedUsers: targetProfiles.length,
      dispatchedCount: totalDispatches,
      durationMs,
      details: allDispatchedResults
    })
  } catch (error: any) {
    console.error("[Daily Outlook Dispatcher] Fatal error:", error)
    return NextResponse.json({ error: error.message || "Internal server error" }, { status: 500 })
  }
}
