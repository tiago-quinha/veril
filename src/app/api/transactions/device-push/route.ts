import { getAdminClient } from "@/lib/supabase-admin"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { NextResponse } from "next/server"
import { sendPushToUser } from "@/lib/web-push"
import { 
  notifyPaydayCaptured, 
  notifyCategoryBudgetThreshold 
} from "@/lib/server-notifications"
import { updateAndCacheUserTelemetry } from "@/lib/server-telemetry"
import { evaluateNotificationLayers } from "@/lib/notification-filter-engine"

const supabaseAdmin = getAdminClient()

export async function POST(request: Request) {
  try {
    const url = new URL(request.url)
    const queryUserId = url.searchParams.get("userId") || url.searchParams.get("user_id")
    const authHeader = request.headers.get("authorization") || request.headers.get("x-device-token") || request.headers.get("x-webhook-secret")
    const secretParam = url.searchParams.get("secret") || url.searchParams.get("key") || url.searchParams.get("token")

    let body: any = {}
    const contentType = request.headers.get("content-type") || ""

    if (contentType.includes("application/json")) {
      body = await request.json().catch(() => ({}))
    } else {
      const rawText = await request.text()
      try {
        body = JSON.parse(rawText)
      } catch {
        body = { raw_text: rawText }
      }
    }

    const { 
      amount, 
      merchant, 
      source = "device-push", 
      raw_text, 
      userId: payloadUserId,
      category_id,
      bank_app,
      date: customDate,
      secret: bodySecret,
      idempotency_key,
      event_id,
      is_retry
    } = body

    const idempotencyKey = idempotency_key || event_id || null
    const rawTextCombined = raw_text || (body.title ? `${body.title} - ${body.text || ""}` : "")

    // 1. Resolve & Authenticate User ID
    let userId: string | null = null

    // A. Check Bearer token (Supabase JWT)
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "").trim()
      const { data: { user: authUser } } = await supabaseAdmin.auth.getUser(token)
      if (authUser) {
        userId = authUser.id
      }
    }

    // B. Check Session Cookie
    if (!userId) {
      try {
        const cookieClient = await createServerClient()
        const { data: { user: cookieUser } } = await cookieClient.auth.getUser()
        if (cookieUser) {
          userId = cookieUser.id
        }
      } catch {}
    }

    // C. Check webhook secret / device token / custom API key, or resolve registered user ID for device push
    const targetUserId = queryUserId || payloadUserId
    const providedSecret = secretParam || bodySecret || authHeader

    if (!userId && targetUserId) {
      const { data: targetProfile } = await supabaseAdmin
        .from("profiles")
        .select("id, custom_api_key")
        .eq("id", targetUserId)
        .single()

      if (targetProfile) {
        if (providedSecret) {
          if (!targetProfile.custom_api_key || targetProfile.custom_api_key === providedSecret) {
            userId = targetProfile.id
          }
        } else {
          // Native Android notification listener or registered device push
          userId = targetProfile.id
        }
      }
    }

    // If still unresolved or unauthenticated, block request
    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized: Valid user ID, authentication token, or webhook secret required" },
        { status: 401 }
      )
    }

    // Ensure authenticated user cannot spoof another user's ID
    if (targetUserId && targetUserId !== userId) {
      const { data: adminProf } = await supabaseAdmin.from("profiles").select("role, is_admin").eq("id", userId).single()
      if (!adminProf?.is_admin && adminProf?.role !== "super_user" && adminProf?.role !== "admin") {
        return NextResponse.json({ error: "Forbidden: Cannot push transactions for other users" }, { status: 403 })
      }
    }

    // 2. Verify Profile & Tier
    const { data: userProfile, error: profileErr } = await supabaseAdmin
      .from("profiles")
      .select("id, subscription_tier, currency, custom_api_key, ai_provider")
      .eq("id", userId)
      .single()

    if (profileErr || !userProfile) {
      return NextResponse.json({ error: "User profile not found" }, { status: 404 })
    }

    const isPro = userProfile.subscription_tier === "PRO" || userProfile.subscription_tier === "pro"

    // 3. Dynamic Multi-Layer Filter Engine Evaluation
    const filterResult = await evaluateNotificationLayers(
      {
        appName: bank_app || body.appName,
        packageName: body.packageName || bank_app,
        title: body.title,
        text: body.text,
        raw_text: rawTextCombined,
        timestamp: body.timestamp
      },
      {
        isProUser: isPro,
        aiProvider: userProfile.ai_provider,
        customApiKey: userProfile.custom_api_key
      }
    )

    // If the multi-layer pipeline rejected the notification, exit cleanly with zero false notifications
    if (!filterResult.isAccepted) {
      return NextResponse.json({
        success: true,
        ignored: true,
        message: `Ignored non-transactional notification (${filterResult.rejectionReason || "filtered"})`,
        layer: filterResult.layerMatched,
        confidence: filterResult.confidence,
        raw_text: rawTextCombined
      })
    }

    let finalMerchant = (merchant || filterResult.extractedMerchant || "").trim()
    let finalAmountRaw = amount !== undefined && amount !== null ? amount : filterResult.extractedAmount
    let flowDirection = filterResult.flowDirection || "outflow"

    if (finalAmountRaw === undefined || finalAmountRaw === null || isNaN(Number(String(finalAmountRaw).replace(',', '.')))) {
      return NextResponse.json(
        { error: "Could not extract valid transaction amount from payload", raw_text: rawTextCombined },
        { status: 400 }
      )
    }

    if (!finalMerchant) {
      finalMerchant = bank_app ? `Transaction via ${bank_app}` : "Device Ingestion"
    }

    // 4. Flow Direction & Signed Amount Calculation
    let parsedAmount = parseFloat(String(finalAmountRaw).replace(',', '.'))
    let finalAmount = flowDirection === "inflow" ? Math.abs(parsedAmount) : -Math.abs(parsedAmount)

    // 5. Automatic Category Classification
    let resolvedCategoryId = category_id || null

    if (!resolvedCategoryId) {
      // Check user merchant rules
      const { data: rules } = await supabaseAdmin
        .from("merchant_rules")
        .select("keyword, category_id")
        .eq("user_id", userId)

      if (rules && rules.length > 0) {
        const lowerMerchant = finalMerchant.toLowerCase()
        const matched = (rules as any[]).find((r: any) => lowerMerchant.includes(r.keyword.toLowerCase()))
        if (matched) {
          resolvedCategoryId = matched.category_id
        }
      }
    }

    // Fallback: If still uncategorized, assign to general "Other" or find matching category
    if (!resolvedCategoryId) {
      const { data: categories } = await supabaseAdmin
        .from("categories")
        .select("id, name")
        .eq("user_id", userId)

      if (categories && categories.length > 0) {
        const fallbackCat = (categories as any[]).find((c: any) => 
          c.name.toLowerCase().includes("outros") || 
          c.name.toLowerCase().includes("other") || 
          c.name.toLowerCase().includes("geral") ||
          c.name.toLowerCase().includes("general")
        ) || categories[0]
        resolvedCategoryId = fallbackCat?.id || null
      }
    }

    // 6. Precise Deduplication Check (Global idempotency key check + jitter window)
    const txDate = customDate 
      ? new Date(customDate).toISOString() 
      : (body.timestamp ? new Date(Number(body.timestamp)).toISOString() : new Date().toISOString())

    // A. Check by unique idempotency key across recent 30 days (prevents duplicate retries/rescans regardless of elapsed time)
    if (idempotencyKey) {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
      const { data: existingIdempotentTxs } = await supabaseAdmin
        .from("tracker_expense")
        .select("id, amount, merchant, date, raw_text")
        .eq("user_id", userId)
        .gte("date", thirtyDaysAgo)
        .like("raw_text", `%[ref:${idempotencyKey}]%`)
        .limit(1)

      if (existingIdempotentTxs && existingIdempotentTxs.length > 0) {
        return NextResponse.json({
          success: true,
          deduplicated: true,
          message: "Transaction already processed (matched idempotency key)",
          transaction: existingIdempotentTxs[0]
        })
      }
    }

    // B. Fallback: Rapid jitter window deduplication for non-ref manual pushes
    const retryWindowStart = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    const { data: recentTxs } = await supabaseAdmin
      .from("tracker_expense")
      .select("id, amount, merchant, date, raw_text")
      .eq("user_id", userId)
      .eq("amount", finalAmount)
      .gte("date", retryWindowStart)

    if (recentTxs && recentTxs.length > 0) {
      const incomingTime = body.timestamp ? Number(body.timestamp) : Date.now()
      const matchedDuplicate = (recentTxs as any[]).find((tx: any) => {
        if (rawTextCombined && tx.raw_text) {
          const cleanExisting = tx.raw_text.replace(/\[ref:[^\]]+\]/g, "").trim()
          const cleanIncoming = rawTextCombined.replace(/\[ref:[^\]]+\]/g, "").trim()
          const existingTime = new Date(tx.date).getTime()
          if (cleanExisting === cleanIncoming && Math.abs(existingTime - incomingTime) < 2 * 60 * 1000) {
            return true
          }
        }
        return false
      })

      if (matchedDuplicate) {
        return NextResponse.json({
          success: true,
          deduplicated: true,
          message: "Transaction already processed (matched recent jitter retry)",
          transaction: matchedDuplicate
        })
      }
    }

    // 7. Record Transaction to Supabase
    const isIncome = finalAmount > 0
    const storedRawText = idempotencyKey 
      ? `${rawTextCombined} [ref:${idempotencyKey}]` 
      : (rawTextCombined || `Device push sync (${source})`)

    const { data: insertedTx, error: insertErr } = await supabaseAdmin
      .from("tracker_expense")
      .insert({
        user_id: userId,
        amount: finalAmount,
        merchant: finalMerchant,
        date: txDate,
        category_id: resolvedCategoryId,
        raw_text: storedRawText,
        source: source
      })
      .select()
      .single()

    if (insertErr) {
      console.error("[Device Push] DB Insert Error:", insertErr)
      return NextResponse.json({ error: "Failed to persist transaction to database", details: insertErr.message }, { status: 500 })
    }

    // 8. Trigger Web Push Notification to User Phone / Browser
    try {
      const KNOWN_BANK_NAMES = [
        "santander", "santander totta", "millennium", "millennium bcp", "caixa geral", "cgd", 
        "caixa geral de depositos", "activobank", "activo bank", "novobanco", "novo banco", 
        "bankinter", "montepio", "banco ctt", "bpi", "moey", "credito agricola", "unibanco", "wizink",
        "revolut", "n26", "wise", "chase", "barclays", "hsbc", "lloyds", "natwest", "monzo", 
        "starling", "citibank", "bank of america", "wells fargo", "capital one", "bbva", 
        "caixabank", "sabadell", "ing", "deutsche bank", "bnp paribas", "nubank", "itau", "bradesco", "inter"
      ]

      const mLower = (finalMerchant || "").toLowerCase().trim()
      const isGenericMerchant = 
        !finalMerchant || 
        mLower === "unknown merchant" || 
        mLower === "device ingestion" ||
        mLower.startsWith("compra") || 
        mLower.startsWith("movimento") ||
        mLower.startsWith("pagamento") ||
        mLower.startsWith("transferencia") ||
        mLower.startsWith("transaction via") ||
        KNOWN_BANK_NAMES.some(b => mLower === b || mLower === `transaction via ${b}` || mLower === `${b} bank` || mLower === `${b} push` || mLower === `${b} outflow` || mLower === `${b} alert`)

      const currencySymbol = userProfile?.currency === "USD" ? "$" : userProfile?.currency === "GBP" ? "£" : "€"
      const amountStr = `${finalAmount < 0 ? "-" : "+"}${currencySymbol}${Math.abs(finalAmount).toFixed(2)}`
      const bankTitle = bank_app ? bank_app.charAt(0).toUpperCase() + bank_app.slice(1) : "Bank Alert"

      const isInflow = finalAmount > 0
      const defaultBody = isInflow 
        ? "Inflow detected · Tap to review & categorize." 
        : isGenericMerchant 
        ? "Tap to identify store & categorize." 
        : "Transaction logged in LEGER_OS · Tap to view."

      // 8. Trigger Web Push Notification to User Phone / Browser (Skip if source is native_android_listener or offline retry)
      if (source !== "native_android_listener" && !is_retry) {
        if (isGenericMerchant) {
          await sendPushToUser(supabaseAdmin, userId, {
            title: `${bankTitle}: ${amountStr}`,
            body: isInflow ? "Inflow received · Tap to identify sender & categorize." : "Tap to identify store & categorize.",
            url: `/resolve/${insertedTx.id}`,
            data: {
              txId: insertedTx.id,
              url: `/resolve/${insertedTx.id}`,
              amount: finalAmount,
              bankApp: bank_app,
              needsName: true,
              type: isInflow ? "inflow" : "outflow"
            }
          })
        } else {
          await sendPushToUser(supabaseAdmin, userId, {
            title: `${finalMerchant}: ${amountStr}`,
            body: defaultBody,
            url: `/resolve/${insertedTx.id}`,
            data: {
              txId: insertedTx.id,
              url: `/resolve/${insertedTx.id}`,
              amount: finalAmount,
              merchant: finalMerchant,
              type: isInflow ? "inflow" : "outflow"
            }
          })
        }
      }

      // Secondary smart notification triggers & telemetry refresh (awaited to guarantee execution on serverless)
      const backgroundTasks: Promise<any>[] = [];
      if (isInflow && (Math.abs(finalAmount) >= 500 || finalMerchant.toLowerCase().includes("ordenado") || finalMerchant.toLowerCase().includes("salary") || finalMerchant.toLowerCase().includes("vencimento") || finalMerchant.toLowerCase().includes("payroll"))) {
        backgroundTasks.push(notifyPaydayCaptured(supabaseAdmin, userId, finalAmount, currencySymbol).catch(console.error));
      } else if (!isInflow && resolvedCategoryId) {
        backgroundTasks.push(notifyCategoryBudgetThreshold(supabaseAdmin, userId, resolvedCategoryId, currencySymbol).catch(console.error));
      }

      backgroundTasks.push(updateAndCacheUserTelemetry(supabaseAdmin, userId).catch(console.error));
      if (backgroundTasks.length > 0) {
        await Promise.allSettled(backgroundTasks);
      }
    } catch (pushErr) {
      console.error("[Device Push] Web push dispatch non-fatal error:", pushErr)
    }

    return NextResponse.json({
      success: true,
      message: "Transaction logged successfully",
      transaction: insertedTx,
      meta: {
        source,
        bank_app: bank_app || "auto-detected",
        parsed_merchant: finalMerchant,
        parsed_amount: finalAmount,
        is_income: isIncome
      }
    })
  } catch (error: any) {
    console.error("[Device Push] Server Error:", error)
    return NextResponse.json({ error: error.message || "Internal server error" }, { status: 500 })
  }
}
