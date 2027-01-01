import { resolveLocale } from "@/lib/i18n"
import { voiceOf } from "@/lib/voice"
import { getAdminClient } from "@/lib/supabase-admin"
import { mayClassifyNotification } from "@/lib/server-auth"
import { hasActivePro } from "@/lib/pro-access"
import { isDeviceTokenValid } from "@/lib/device-auth"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { NextResponse } from "next/server"
import { sendPushToUser } from "@/lib/web-push"
import { 
  notifyPaydayCaptured, 
  notifyCategoryBudgetThreshold 
} from "@/lib/server-notifications"
import { calculateServerTelemetry, updateAndCacheUserTelemetry } from "@/lib/server-telemetry"
import { captureMessage } from "@/lib/capture-message"
import { guessCategory, isSalary, matchRule } from "@/lib/categorize"
import { findCategory } from "@/lib/default-categories"
import { walletBalance } from "@/lib/wallets"
import { cache } from "@/lib/cache"
import { evaluateNotificationLayers } from "@/lib/notification-filter-engine"

const supabaseAdmin = getAdminClient()

/**
 * Leniently parses incoming payload from standard JSON, unquoted pseudo-JSON (e.g. Apple Shortcuts text output),
 * URL-encoded forms, or plain text.
 */
function parseLenientPayload(raw: string): Record<string, any> {
  if (!raw || typeof raw !== "string") return {}
  const trimmed = raw.trim()
  if (!trimmed) return {}

  // 1. Try standard JSON
  try {
    const parsed = JSON.parse(trimmed)
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed
    }
  } catch {}

  // 2. Try URL search params if it looks like key=value&key2=value2
  if (trimmed.includes("=") && !trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    try {
      const params = new URLSearchParams(trimmed)
      const res: Record<string, any> = {}
      for (const [k, v] of params.entries()) {
        res[k] = v
      }
      if (Object.keys(res).length > 0) return res
    } catch {}
  }

  // 3. Relaxed / unquoted JSON parsing for payloads like:
  // {amount : -V_AMOUNT , merchant : V_MERCHANT , source : apple_pay, raw_text : Compra Apple Pay V_MERCHANT V_AMOUNT}
  const result: Record<string, any> = {}
  const kvRegex = /(?:^|[,{\n;])\s*([a-zA-Z0-9_$-]+|"[^"]+"|'[^']+')\s*[:=]\s*([\s\S]*?)(?=(?:,\s*(?:[a-zA-Z0-9_$-]+|"[^"]+"|'[^']+')\s*[:=])|(?:\s*})|$)/g

  let match: RegExpExecArray | null
  while ((match = kvRegex.exec(trimmed)) !== null) {
    const key = match[1].trim().replace(/^["']|["']$/g, "")
    const val = match[2].trim().replace(/^["']|["']$/g, "")
    if (key) {
      result[key] = val
    }
  }

  if (Object.keys(result).length > 0) {
    return result
  }

  return { raw_text: trimmed }
}

/**
 * Cleans and parses arbitrary amount inputs from numbers, strings, negative signs with spaces, currency symbols, and European decimals.
 */
function cleanAndParseAmount(val: any): number | null {
  if (val === undefined || val === null) return null
  if (typeof val === "number" && !isNaN(val)) return val

  const str = String(val).trim()
  if (!str) return null

  // Ignore template placeholders like V_AMOUNT or -V_AMOUNT
  if (/v_amount/i.test(str)) return null

  const isNegative = str.includes("-")
  let clean = str
    .replace(/[€$£¥₹₩₺₴₸₫₭฿₱₲RCHFkrzłKčFtlei\s]/gi, "")
    .replace(/EUR|USD|GBP|BRL|CAD|AUD|CHF|PLN|CZK|SEK|NOK|DKK/gi, "")
    .trim()
  clean = clean.replace(/^[+-]+/, "").trim()

  if (!clean) return null

  if (clean.includes(",") && clean.includes(".")) {
    if (clean.indexOf(",") < clean.indexOf(".")) {
      clean = clean.replace(/,/g, "")
    } else {
      clean = clean.replace(/\./g, "").replace(",", ".")
    }
  } else if (clean.includes(",")) {
    clean = clean.replace(",", ".")
  }

  const num = parseFloat(clean)
  if (isNaN(num)) return null

  return isNegative ? -Math.abs(num) : num
}

/**
 * Extracts merchant and amount from Apple Pay style raw text if explicit fields were omitted or placeholders.
 */
function extractFromRawTextFallback(rawText: string) {
  if (!rawText) return {}
  const cleaned = rawText.trim()

  // Pattern 1: Compra Apple Pay <MERCHANT> <AMOUNT>
  // e.g. "Compra Apple Pay Starbucks 14.50" or "Compra Apple Pay Continente 24.50 €"
  const applePayPattern = /Compra\s+Apple\s+Pay\s+(.+?)\s+([+-]?\s*\d+(?:[.,]\d+)?\s*(?:€|\$|EUR|USD|GBP|R\$)?)\s*$/i
  const match = cleaned.match(applePayPattern)
  if (match) {
    const rawAmt = match[2]
    const parsedAmt = cleanAndParseAmount(rawAmt)
    const mName = match[1].trim()
    return {
      extractedMerchant: !/v_merchant/i.test(mName) ? mName : null,
      extractedAmount: parsedAmt !== null ? -Math.abs(parsedAmt) : null,
      flowDirection: "outflow" as const
    }
  }

  return {}
}

export async function POST(request: Request) {
  try {
    const url = new URL(request.url)
    const queryUserId = url.searchParams.get("userId") || url.searchParams.get("user_id")
    const authHeader = request.headers.get("authorization") || request.headers.get("x-device-token") || request.headers.get("x-webhook-secret")
    const secretParam = url.searchParams.get("secret") || url.searchParams.get("key") || url.searchParams.get("token")

    let rawBodyText = ""
    try {
      rawBodyText = await request.text()
    } catch {
      rawBodyText = ""
    }
    // A bank alert is a line or two. Anything longer only keeps the server busy
    if (rawBodyText.length > 8192) {
      return NextResponse.json({ error: "Alert too long" }, { status: 413 })
    }
    // Long runs of spaces make the text patterns below very slow
    rawBodyText = rawBodyText.replace(/[^\S\r\n]{2,}/g, " ")

    const body: any = parseLenientPayload(rawBodyText)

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
    const rawTextCombined = raw_text || (body.title ? `${body.title} - ${body.text || ""}` : (typeof body === "string" ? body : ""))

    // Resolve default bank_app for Apple Pay shortcuts
    const isAppleSource = 
      source === "apple_pay" || 
      source === "apple-pay" || 
      source === "apple_shortcuts" || 
      source === "apple-shortcuts" ||
      rawTextCombined.toLowerCase().includes("apple pay")

    const resolvedBankApp = bank_app || (isAppleSource ? "Apple Pay" : undefined)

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

    // C. Check cryptographic per-user device webhook token (timing-safe HMAC)
    const targetUserId = queryUserId || payloadUserId
    const providedSecret =
      request.headers.get("x-device-secret") ||
      secretParam ||
      bodySecret ||
      authHeader

    if (!userId && targetUserId && providedSecret) {
      if (await isDeviceTokenValid(supabaseAdmin, targetUserId, providedSecret)) {
        const { data: targetProfile } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("id", targetUserId)
          .single()
        if (targetProfile) {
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

    // Parse direct amount and merchant with robust fallbacks
    let directParsedAmount = cleanAndParseAmount(amount)
    let directParsedMerchant = merchant && !/v_merchant/i.test(String(merchant)) ? String(merchant).trim() : null

    // Fallback extraction from raw_text
    const rawFallback = extractFromRawTextFallback(rawTextCombined)
    if (directParsedAmount === null && rawFallback.extractedAmount !== undefined && rawFallback.extractedAmount !== null) {
      directParsedAmount = rawFallback.extractedAmount
    }
    if (!directParsedMerchant && rawFallback.extractedMerchant) {
      directParsedMerchant = rawFallback.extractedMerchant
    }

    // 2. Verify Profile & Tier
    const { data: userProfile, error: profileErr } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single()

    if (profileErr || !userProfile) {
      return NextResponse.json({ error: "User profile not found" }, { status: 404 })
    }

    const isPro = hasActivePro(userProfile)
    const voice = voiceOf(resolveLocale(userProfile.language))

    // 3. Dynamic Multi-Layer Filter Engine Evaluation
    const filterResult = await evaluateNotificationLayers(
      {
        appName: resolvedBankApp || body.appName,
        packageName: body.packageName || resolvedBankApp,
        title: body.title,
        text: body.text,
        raw_text: rawTextCombined,
        timestamp: body.timestamp
      },
      {
        isProUser: isPro,
        aiProvider: userProfile.ai_provider,
        customApiKey: userProfile.custom_api_key,
        mayUseAi: () => mayClassifyNotification(userId)
      }
    )

    // If the multi-layer pipeline rejected the notification and no explicit amount was provided, exit cleanly
    if (!filterResult.isAccepted && directParsedAmount === null) {
      return NextResponse.json({
        success: true,
        ignored: true,
        message: `Ignored non-transactional notification (${filterResult.rejectionReason || "filtered"})`,
        layer: filterResult.layerMatched,
        confidence: filterResult.confidence,
        raw_text: rawTextCombined
      })
    }

    let finalMerchant = (directParsedMerchant || filterResult.extractedMerchant || "").trim()
    let flowDirection = filterResult.flowDirection || (isAppleSource ? "outflow" : "outflow")

    // Determine final signed amount
    let finalAmount: number
    if (directParsedAmount !== null) {
      if (directParsedAmount < 0) {
        finalAmount = -Math.abs(directParsedAmount)
        flowDirection = "outflow"
      } else if (flowDirection === "inflow" || rawTextCombined.toLowerCase().includes("vencimento") || rawTextCombined.toLowerCase().includes("salary") || rawTextCombined.toLowerCase().includes("reembolso")) {
        finalAmount = Math.abs(directParsedAmount)
        flowDirection = "inflow"
      } else {
        // In explicit payment/apple pay contexts, positive amounts are outflows
        finalAmount = isAppleSource || rawTextCombined.toLowerCase().includes("compra") ? -Math.abs(directParsedAmount) : -Math.abs(directParsedAmount)
      }
    } else if (filterResult.extractedAmount !== null && filterResult.extractedAmount !== undefined) {
      finalAmount = flowDirection === "inflow" ? Math.abs(filterResult.extractedAmount) : -Math.abs(filterResult.extractedAmount)
    } else {
      return NextResponse.json(
        { error: "Could not extract valid transaction amount from payload", raw_text: rawTextCombined },
        { status: 400 }
      )
    }

    if (!finalMerchant) {
      finalMerchant = resolvedBankApp ? `Transaction via ${resolvedBankApp}` : (isAppleSource ? "Apple Pay Purchase" : "Device Ingestion")
    }

    // 5. Automatic Category Classification
    let resolvedCategoryId = category_id || null

    if (!resolvedCategoryId) {
      // Check user merchant rules
      const { data: rules } = await supabaseAdmin
        .from("merchant_rules")
        .select("keyword, category_id")
        .eq("user_id", userId)

      resolvedCategoryId = matchRule(finalMerchant, rules as any[])?.category_id ?? null
    }

    // Otherwise what is widely known, then the person's own "Other". Never a guess: an unknown shop stays
    // without a category, which is what puts it in the list to review
    if (!resolvedCategoryId) {
      const { data: categories } = await supabaseAdmin
        .from("categories")
        .select("id, name")
        .eq("user_id", userId)

      if (categories && categories.length > 0) {
        const fallbackCat = (isSalary(finalMerchant, finalAmount, userProfile.paycheck_keyword) ? findCategory(categories as any[], "income") : undefined)
          ?? guessCategory(finalMerchant, categories as any[])
          ?? (categories as any[]).find((c: any) =>
          c.name.toLowerCase().includes("outros") || 
          c.name.toLowerCase().includes("other") || c.name.toLowerCase().includes("outro") || 
          c.name.toLowerCase().includes("geral") ||
          c.name.toLowerCase().includes("general")
        )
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

    // Which card does this banking app belong to?
    const sourceApp: string | null = String(body.packageName || resolvedBankApp || "").slice(0, 120) || null
    let walletId: string | null = null
    if (sourceApp) {
      const { data: route } = await supabaseAdmin
        .from("wallet_routes")
        .select("wallet_id")
        .eq("user_id", userId)
        .eq("source_app", sourceApp)
        .maybeSingle()
      walletId = route?.wallet_id ?? null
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
        source: source,
        source_app: sourceApp,
        wallet_id: walletId
      })
      .select()
      .single()

    if (insertErr) {
      console.error("[Device Push] DB Insert Error:", insertErr)
      return NextResponse.json({ error: "Failed to persist transaction to database", details: insertErr.message }, { status: 500 })
    }

    // What this payment leaves: shown in the capture notification
    let afterPayment: string | null = null
    if (finalAmount < 0) {
      try {
        const symbol = userProfile?.currency === "USD" ? "$" : userProfile?.currency === "GBP" ? "£" : "€"
        if (walletId) {
          const [{ data: card }, { data: cardTxs }] = await Promise.all([
            supabaseAdmin.from("wallets").select("id, name, opening_balance, opening_date").eq("id", walletId).single(),
            supabaseAdmin.from("tracker_expense").select("amount, date, wallet_id").eq("user_id", userId).eq("wallet_id", walletId),
          ])
          if (card) afterPayment = captureMessage(symbol, { card: { name: card.name, balance: walletBalance(card, cardTxs || []) } }, voice)
        } else {
          cache.delete(`telemetry:${userId}:now`) // must include the row just inserted
          const telemetry: any = await calculateServerTelemetry(supabaseAdmin, userId)
          afterPayment = captureMessage(symbol, { safeDaily: telemetry?.safeDailySpend }, voice)
        }
      } catch (err) {
        console.error("[Device Push] could not compute the after-payment line:", err)
      }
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
      const amountStr = `${finalAmount < 0 ? "-" : "+"}${currencySymbol}${voice.dec(Math.abs(finalAmount), 2)}`
      const bankTitle = bank_app ? bank_app.charAt(0).toUpperCase() + bank_app.slice(1) : voice.t("Bank alert")

      const isInflow = finalAmount > 0
      const defaultBody = afterPayment ?? (isInflow 
        ? voice.t("Money in. Tap to review.") 
        : isGenericMerchant 
        ? voice.t("Tap to say where you spent it.") 
        : voice.t("Saved in Veril. Tap to see it."))

      // 8. Trigger Web Push Notification to User Phone / Browser (Skip if source is native_android_listener or offline retry)
      if (source !== "native_android_listener" && !is_retry) {
        if (isGenericMerchant) {
          await sendPushToUser(supabaseAdmin, userId, {
            title: `${bankTitle}: ${amountStr}`,
            body: isInflow ? voice.t("Money in. Tap to say who sent it.") : voice.t("Tap to say where you spent it."),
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
      if (isSalary(`${finalMerchant} ${rawTextCombined}`, finalAmount, userProfile.paycheck_keyword)) {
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
      capture_message: afterPayment,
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
