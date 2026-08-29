import { getAdminClient } from "@/lib/supabase-admin"
import { NextResponse } from "next/server"
import { generateAIContent } from "@/lib/ai-bridge"
import { sendPushToUser } from "@/lib/web-push"
import { 
  notifyPaydayCaptured, 
  notifyCategoryBudgetThreshold 
} from "@/lib/server-notifications"
import { updateAndCacheUserTelemetry } from "@/lib/server-telemetry"

const supabaseAdmin = getAdminClient()

// Multi-lingual denylist for marketing campaigns, loans, credit lines, OTPs, and balance inquiries
const MARKETING_AND_NON_TX_KEYWORDS = [
  // 1. Loans, Credit Lines, Personal Finance Offers (PT, EN, ES, FR, DE)
  "crédito pessoal", "credito pessoal", "crédito habitação", "credito habitacao", "crédito pré-aprovado",
  "credito pre-aprovado", "crédito preaprovado", "credito preaprovado", "pré-aprovado", "pre-aprovado",
  "peça já", "peca ja", "peça o seu", "peca o seu", "ganhe até", "ganhe ate", "ganhe", "convide um amigo",
  "convide", "convidar", "oferta especial", "oferta exclusiva", "campanha", "desconto", "adesão", "adesao",
  "aderir", "bónus de adesão", "bonus de adesao", "taxa de juro", "tanf", "taeg", "tan", "simule já",
  "simule ja", "simulação", "simulacao", "aproveite já", "aproveite", "limite disponível", "limite disponivel",
  "aumente o seu limite", "solicite", "préstamo", "prestamo", "préstamo preconcedido", "prestamo preconcedido",
  "solicita ya", "gana hasta", "invita a un amigo", "promoción", "promocion", "tipo de interés", "tipo de interes",
  "tae", "tin", "simula tu cuota", "prêt personnel", "pret personnel", "crédit pré-accordé", "credit pre-accorde",
  "offre spéciale", "offre speciale", "profitez de", "parrainez un ami", "gagnez jusqu'à", "taux d'intérêt",
  "kreditangebot", "persönlicher kredit", "vorab genehmigt", "jetzt beantragen", "freunde werben", "sonderangebot",
  "pre-approved", "preapproved", "apply now", "apply today", "invite a friend", "refer a friend", "earn up to",
  "loan offer", "personal loan", "credit line", "special offer", "promotional offer", "exclusive offer",
  "exclusive deal", "cashback offer", "boost your limit", "apr", "interest rate",

  // 2. OTP Security & Verification Codes (PT, EN, ES, FR, DE)
  "código de validação", "codigo de validacao", "código de segurança", "codigo de seguranca",
  "código de autorização", "codigo de autorizacao", "código sms", "codigo sms", "código mbway para levantamento",
  "código de verificação", "codigo de verificacion", "code de sécurité", "code de securite", "code de validation",
  "sicherheitscode", "bestätigungscode", "verification code", "security code", "auth code", "one-time password",
  "otp", "2fa code",

  // 3. Balance Statements & Informational Inquiries (PT, EN, ES, FR, DE)
  "o seu saldo é", "o seu saldo e", "o seu saldo actual", "saldo atual", "saldo contabilístico", "extrato disponível",
  "extrato disponivel", "fatura disponível", "fatura disponivel", "segurança santander", "aviso de segurança",
  "tu saldo actual es", "extracto disponible", "votre solde est", "relevé disponible", "ihr kontostand beträgt",
  "your balance is", "current balance", "statement is ready", "e-statement", "monthly statement", "security alert"
]

// Multi-lingual outflow keywords for deterministic sign detection
const OUTFLOW_KEYWORDS = [
  // Portuguese
  "saída", "saida", "débito", "debito", "compra", "compra com cartão", "compra cartao", "pagamento",
  "pagamento de serviços", "pagamento de servicos", "pagamento contactless", "transferência enviada",
  "transferencia enviada", "transferência realizada", "transferencia realizada", "débito direto", "debito direto",
  "levantamento", "levantamento multibanco", "mb way enviado", "mbway enviado", "envio mb way", "envio mbway",
  "autorização de débito", "comissão", "imposto do selo", "despesa", "gasto",
  // English
  "spent", "debit", "debited", "withdrawal", "withdrew", "paid", "payment to", "payment sent", "charge",
  "charged", "purchase", "card purchase", "pos transaction", "direct debit", "fee", "transfer sent",
  "sent money to", "bill payment", "contactless payment", "apple pay purchase", "google pay purchase", "card transaction",
  // Spanish
  "cargo", "cargo en cuenta", "salida", "pago", "pago con tarjeta", "pago de servicios", "retirada",
  "retirada en cajero", "bizum enviado", "transferencia emitida", "recibo domiciliado",
  // French
  "achat", "paiement", "paiement par carte", "retrait", "virement émis", "virement envoyé", "prélèvement", "prelevement", "dépense",
  // German
  "ausgabe", "zahlung", "kartenzahlung", "lastschrift", "abhebung", "überweisung gesendet", "ueberweisung gesendet", "gebühr"
]

// Multi-lingual inflow keywords for deterministic sign detection
const INFLOW_KEYWORDS = [
  // Portuguese
  "entrada", "crédito", "credito", "recebida", "recebido", "recebeu", "recebeste", "transferência recebida",
  "transferencia recebida", "reembolso", "depósito", "deposito", "vencimento", "ordenado", "salário", "salario",
  "cashback", "mbway recebido", "mb way recebido", "enviou-te", "enviou-lhe", "enviou lhe", "recebeu transferência",
  "recebeu transferencia", "devolução", "devolucao", "rendimento", "ganho", "bonus", "bónus", "prémio", "premio",
  // English
  "refund", "refunded", "credit", "credited", "received", "received from", "salary", "payroll", "paycheck",
  "deposit", "deposited", "inflow", "cashback", "incoming transfer", "money received", "funds received", "dividend", "interest credited", "earnings",
  // Spanish
  "ingreso", "ingreso en cuenta", "transferencia recibida", "bizum recibido", "nómina", "nomina", "abono", "bonificación", "bonificacion",
  // French
  "virement reçu", "salaire", "dépôt", "depot", "avoir",
  // German
  "gutschrift", "einzahlung", "gehalt", "lohn", "überweisung erhalten", "ueberweisung erhalten", "erstattung", "rückerstattung"
]

export async function POST(request: Request) {
  try {
    const url = new URL(request.url)
    const queryUserId = url.searchParams.get("userId") || url.searchParams.get("user_id")
    const authHeader = request.headers.get("authorization") || request.headers.get("x-device-token")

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
      date: customDate
    } = body

    // 0. Fast-Reject Non-Banking Apps and Internal System Broadcasts
    const incomingApp = String(bank_app || body.appName || "").toLowerCase()
    const incomingText = String(raw_text || body.text || "").toLowerCase()
    const incomingTitle = String(body.title || "").toLowerCase()
    const rawTextCombined = raw_text || (body.title ? `${body.title} - ${body.text || ""}` : "")
    const lowerRaw = rawTextCombined.toLowerCase()

    if (
      incomingApp.includes("legeros") || 
      incomingApp.includes("telegram") || 
      incomingApp.includes("whatsapp") || 
      incomingApp.includes("discord") ||
      incomingText.includes("portfolio wrap") ||
      incomingText.includes("morning outlook")
    ) {
      return NextResponse.json({ success: true, ignored: true, message: "Ignored non-transaction / system notification" })
    }

    // 0.1 Fast-Reject Marketing Campaigns, Loans, Credit Line Promos & OTPs (Layer 1 Deterministic Denylist)
    const isMarketingOrNonTx = MARKETING_AND_NON_TX_KEYWORDS.some(kw => {
      if (kw.length <= 4) {
        const regex = new RegExp(`\\b${kw}\\b`, "i")
        return regex.test(lowerRaw)
      }
      return lowerRaw.includes(kw)
    })
    if (isMarketingOrNonTx) {
      return NextResponse.json({ 
        success: true, 
        ignored: true, 
        message: "Ignored promotional / marketing notification or security code", 
        raw_text: rawTextCombined 
      })
    }

    // 1. Resolve User ID
    let userId = queryUserId || payloadUserId

    // Check bearer token if passed as Supabase JWT
    if (!userId && authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "").trim()
      const { data: { user: authUser } } = await supabaseAdmin.auth.getUser(token)
      if (authUser) {
        userId = authUser.id
      }
    }

    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized: Missing userId query parameter or authentication token" },
        { status: 401 }
      )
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
    const hasCustomKey = Boolean(userProfile.custom_api_key)

    let finalMerchant = (merchant || "").trim()
    let finalAmountRaw = amount
    let aiDetectedType: "inflow" | "outflow" | null = null

    // 3. AI Extraction & Strict Intent Classifier - STRICTLY EXCLUSIVE TO PRO USERS
    if ((!finalMerchant || finalAmountRaw === undefined || finalAmountRaw === null) && rawTextCombined) {
      if (!isPro) {
        return NextResponse.json(
          { 
            error: "Autonomous AI transaction extraction from push notifications is exclusive to LEGER_OS PRO subscribers. Upgrade to PRO to activate real-time AI parsing.",
            code: "PRO_REQUIRED"
          },
          { status: 403 }
        )
      }

      try {
        const aiPrompt = `
          You are the real-time bank transaction parsing engine for LEGER_OS.
          Analyze this incoming device notification / SMS text:
          "${rawTextCombined}"
          
          CRITICAL CLASSIFICATION RULE:
          Determine if this text represents an ACTUAL, EXECUTED financial transaction (a real payment, card purchase, debit, incoming transfer, deposit, or salary payment).
          If this is a marketing campaign (e.g. loan offers, pre-approved credit, promotional bonus, invite rewards), a 2FA / OTP verification code, or an informational balance summary, you MUST set "is_actual_transaction": false.

          Format your output strictly as a JSON object:
          {
            "is_actual_transaction": boolean, // true ONLY if money was actually charged, spent, debited, deposited, or received. Set false for marketing campaigns (e.g. "pre-approved €500 loan"), OTP codes, or account balance summaries.
            "rejection_reason": string | null, // e.g. "marketing_campaign", "loan_offer", "otp_code", "balance_inquiry" or null if valid transaction
            "merchant": string, // Extract business/store/merchant/sender/recipient name. Clean & concise (e.g. "Continente", "Uber", "Spotify"). If unknown, return "Unknown Merchant".
            "amount": number | null, // Numerical amount as a positive decimal (e.g. 14.50). If not an actual transaction or unknown, return null.
            "type": "outflow" | "inflow" // "inflow" for money received, deposits, salary; "outflow" for purchases, payments, debits.
          }
        `
        const aiResText = await generateAIContent(aiPrompt, {
          jsonMode: true,
          modelType: "flash",
          provider: userProfile.ai_provider || undefined,
          customKey: userProfile.custom_api_key || undefined
        })
        const parsed = JSON.parse(aiResText)

        // If AI classifies notification as marketing or non-transaction, discard immediately
        if (parsed.is_actual_transaction === false) {
          return NextResponse.json({
            success: true,
            ignored: true,
            message: `Ignored promotional/non-transactional notification (${parsed.rejection_reason || "marketing/informational"})`,
            raw_text: rawTextCombined
          })
        }

        if (!finalMerchant && parsed.merchant) {
          finalMerchant = parsed.merchant
        }
        if ((finalAmountRaw === undefined || finalAmountRaw === null) && parsed.amount !== null) {
          finalAmountRaw = parsed.amount
        }
        if (parsed.type === "inflow") {
          aiDetectedType = "inflow"
        } else if (parsed.type === "outflow") {
          aiDetectedType = "outflow"
        }
      } catch (aiErr) {
        console.error("[Device Push] AI Extraction failed:", aiErr)
      }
    }

    if (finalAmountRaw === undefined || finalAmountRaw === null || isNaN(Number(String(finalAmountRaw).replace(',', '.')))) {
      return NextResponse.json(
        { error: "Could not extract valid transaction amount from payload", raw_text: rawTextCombined },
        { status: 400 }
      )
    }

    if (!finalMerchant) {
      finalMerchant = bank_app ? `Transaction via ${bank_app}` : "Device Ingestion"
    }

    // 4. Deterministic Sign Calculation
    let parsedAmount = parseFloat(String(finalAmountRaw).replace(',', '.'))
    const isExplicitlyNegative = parsedAmount < 0
    let finalAmount = Math.abs(parsedAmount)

    const hasInflowKeyword = INFLOW_KEYWORDS.some(kw => lowerRaw.includes(kw))
    const hasOutflowKeyword = OUTFLOW_KEYWORDS.some(kw => lowerRaw.includes(kw))

    // Inflow takes priority if explicit keyword or AI classification says inflow
    if ((hasInflowKeyword || aiDetectedType === "inflow") && !hasOutflowKeyword) {
      finalAmount = Math.abs(parsedAmount) // Positive Inflow
    } else if (hasOutflowKeyword || isExplicitlyNegative || aiDetectedType === "outflow") {
      finalAmount = -Math.abs(parsedAmount) // Negative Outflow
    } else {
      // Default to outflow
      finalAmount = -Math.abs(parsedAmount)
    }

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

    // 6. Deduplication Check (within 3-minute window)
    const txDate = customDate ? new Date(customDate).toISOString() : new Date().toISOString()
    const windowStart = new Date(Date.now() - 3 * 60 * 1000).toISOString()
    
    const { data: duplicateTx } = await supabaseAdmin
      .from("tracker_expense")
      .select("id, amount, merchant, date")
      .eq("user_id", userId)
      .eq("merchant", finalMerchant)
      .eq("amount", finalAmount)
      .gte("created_at", windowStart)
      .limit(1)

    if (duplicateTx && duplicateTx.length > 0) {
      return NextResponse.json({
        success: true,
        deduplicated: true,
        message: "Transaction already processed within deduplication window",
        transaction: duplicateTx[0]
      })
    }

    // 7. Record Transaction to Supabase
    const isIncome = finalAmount > 0

    const { data: insertedTx, error: insertErr } = await supabaseAdmin
      .from("tracker_expense")
      .insert({
        user_id: userId,
        amount: finalAmount,
        merchant: finalMerchant,
        date: txDate,
        category_id: resolvedCategoryId,
        raw_text: rawTextCombined || `Device push sync (${source})`,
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

      if (isGenericMerchant) {
        await sendPushToUser(supabaseAdmin, userId, {
          title: `${bankTitle}: ${amountStr}`,
          body: isInflow ? "Inflow received · Tap to identify sender & categorize." : "Tap to identify store & categorize.",
          url: `/?resolveTxId=${insertedTx.id}`,
          data: {
            txId: insertedTx.id,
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
          url: `/?resolveTxId=${insertedTx.id}`,
          data: {
            txId: insertedTx.id,
            amount: finalAmount,
            merchant: finalMerchant,
            type: isInflow ? "inflow" : "outflow"
          }
        })
      }

      // Secondary smart notification triggers (non-blocking)
      if (isInflow && (Math.abs(finalAmount) >= 500 || finalMerchant.toLowerCase().includes("ordenado") || finalMerchant.toLowerCase().includes("salary") || finalMerchant.toLowerCase().includes("vencimento") || finalMerchant.toLowerCase().includes("payroll"))) {
        notifyPaydayCaptured(supabaseAdmin, userId, finalAmount, currencySymbol).catch(console.error)
      } else if (!isInflow && resolvedCategoryId) {
        notifyCategoryBudgetThreshold(supabaseAdmin, userId, resolvedCategoryId, currencySymbol).catch(console.error)
      }

      // Background asynchronous telemetry refresh (non-blocking)
      updateAndCacheUserTelemetry(supabaseAdmin, userId).catch(console.error)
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
