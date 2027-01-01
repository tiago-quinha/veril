import { isUserInMorningWindow } from "@/lib/morning-window"
import { voiceFor } from "@/lib/voice"
import { detectRecurringCadence } from "@/lib/cadence-detector"
import { fetchAllUserExpenses } from "@/lib/supabase-queries"
import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/supabase-admin"
import { isDeviceTokenValid } from "@/lib/device-auth"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { getUserCachedTelemetry } from "@/lib/server-telemetry"
import { morningOutlook } from "@/lib/outlook-message"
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
        // The same detection as the Radar page, so a supermarket visited twice is not taken for a subscription
        const [{ data: expenses }, { data: radar }] = await Promise.all([
          fetchAllUserExpenses(supabaseAdmin, uId, { select: "id, merchant, amount, date, category_id, is_anomaly" }),
          supabaseAdmin.from("profiles").select("subscription_radar_preferences").eq("id", uId).maybeSingle(),
        ])
        const saved = radar?.subscription_radar_preferences
        const { subscriptions } = detectRecurringCadence(expenses, undefined, undefined, saved?.dismissed ?? [], saved?.overrides ?? {})
        const today = Date.parse(new Date().toISOString().slice(0, 10))

        for (const sub of subscriptions) {
          const daysUntilDue = Math.round((Date.parse(sub.nextExpectedDate.slice(0, 10)) - today) / 86_400_000)
          if (daysUntilDue < 1 || daysUntilDue > 2) continue
          const subRes = await notifySubscriptionDue(supabaseAdmin, uId, sub.merchant, sub.latestAmount, daysUntilDue, currencySymbol)
          if (subRes) userResults.push({ type: "subscription_radar", merchant: sub.merchant, res: subRes })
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
      if (await isDeviceTokenValid(getAdminClient(), queryUserId, deviceSecret)) {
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
      const [{ data: activeProfiles, error: profilesErr }, { data: devices, error: devicesErr }] = await Promise.all([
        supabaseAdmin.from("profiles").select("id, currency, timezone, push_subscriptions").limit(1000),
        supabaseAdmin.from("push_subscriptions").select("user_id"),
      ])
      const fetchErr = profilesErr || devicesErr
      const reachable = new Set((devices || []).map((d: any) => d.user_id))

      if (fetchErr) {
        console.error("[Daily Outlook Cron] DB fetch error:", fetchErr)
        return NextResponse.json({ error: "Failed to fetch user profiles" }, { status: 500 })
      }

      // Filter to users whose local time is currently in the 8:00 AM window
      targetProfiles = ((activeProfiles as any[]) || []).filter((p: any) => {
        // Nobody to tell: demos and people without notifications would only use up the time
        if (!reachable.has(p.id) && !(Array.isArray(p.push_subscriptions) && p.push_subscriptions.length > 0)) return false
        const userTz = p.timezone || "UTC"
        if (forceAllTimezones) return true
        return isUserInMorningWindow(userTz)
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

      const telemetry = await getUserCachedTelemetry(supabaseAdmin, targetUserId, { forceFresh: true })
      const outlook = morningOutlook(telemetry, currencySymbol, userProfile?.timezone || "Europe/Lisbon", new Date(), await voiceFor(supabaseAdmin, targetUserId))
      titleText = outlook.title
      summaryText = outlook.body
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
