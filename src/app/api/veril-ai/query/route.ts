import { resolveLocale } from "@/lib/i18n";
import { NextResponse } from "next/server";
import { hasActivePro } from "@/lib/pro-access";
import { generateAIContent } from "@/lib/ai-bridge";
import { verifyAndConsumeQuota } from "@/lib/server-auth";
import { getAdminClient } from "@/lib/supabase-admin";
import { calculateServerTelemetry } from "@/lib/server-telemetry";
import { fetchAllUserExpenses } from "@/lib/supabase-queries";
import { walletBalance } from "@/lib/wallets";
import { normalizeJournal, buildUpdatedJournal } from "@/lib/journal-utils";
import { searchFinancialWeb } from "@/lib/web-search";
import { detectRecurringCadence } from "@/lib/cadence-detector";
import { VERIL_KNOWLEDGE_BASE } from "@/lib/veril-knowledge";
import { buildTemporalContext, detectDeterministicWebSearch } from "@/lib/ai-temporal";
import { describeActions, historyBlock, merchantsBlock, savingsBlock } from "@/lib/ai-answer";
import { voiceOf } from "@/lib/voice";

export async function POST(request: Request) {
  try {
    const { allowed, reason, userId, customApiKey, aiProvider } = await verifyAndConsumeQuota(request);

    if (!allowed) {
      return NextResponse.json({ error: reason }, { status: 403 });
    }

    const supabaseAdmin = getAdminClient();
    const body = await request.json();
    // Figures are never taken from the browser: they come from the same calculation as the dashboard
    const { query, userName, clientDate, history } = body;

    const name = userName || "User";

    let historyContext = "";
    if (history && Array.isArray(history) && history.length > 0) {
      const recentHistory = history.slice(-10);
      historyContext = "CONVERSATION HISTORY (FOR CONTEXT):\n" + recentHistory
        .map((msg: any) => `- ${msg.role === "user" ? "User" : "Assistant"}: ${msg.content}`)
        .join("\n") + "\n";
    }

    // --- STEP 0.5: Server-side Telemetry & Profile Context Retrieval ---
    let finalTelemetry: any = null;
    let finalCategories: any[] = [];
    let cardsContext = "";
    let profileData: any = null;
    let allUserCategories: any[] = [];
    let allUserBudgets: any[] = [];
    let userPortfolioAssets: any[] = [];
    let recentTxRows: any[] = [];
    let cadenceSummaryContext = "";

    if (userId) {
      try {
        const [serverDataRes, profileRes, catsRes, budgetsRes, portfolioRes, txRes, walletsRes, cardTxRes] = await Promise.all([
          calculateServerTelemetry(supabaseAdmin, userId, clientDate).catch(telErr => {
            console.error("Failed to calculate server-side telemetry:", telErr);
            return null;
          }),
          supabaseAdmin.from("profiles").select("*").eq("id", userId).single(),
          supabaseAdmin.from("categories").select("*").eq("user_id", userId),
          supabaseAdmin.from("budgets").select("*").eq("user_id", userId),
          supabaseAdmin.from("portfolio_assets").select("*").eq("user_id", userId),
          // The whole history: window totals are only right if nothing is cut off
          fetchAllUserExpenses(supabaseAdmin, userId, { select: "id, date, merchant, amount, category_id, is_anomaly, raw_text", ascending: false }),
          supabaseAdmin.from("wallets").select("id, name, opening_balance, opening_date").eq("user_id", userId),
          fetchAllUserExpenses(supabaseAdmin, userId, { select: "amount, date, wallet_id", scope: "all" })
        ]);

        if (serverDataRes) {
          finalTelemetry = serverDataRes;
          finalCategories = serverDataRes.categoriesDetailed;
        }
        if (walletsRes.data?.length) {
          cardsContext = "SEPARATE CARDS (money apart from the main account; never add it to the figures above):\n" + walletsRes.data
            .map((w: any) => `- ${w.name}: ${walletBalance(w, (cardTxRes.data || []) as any[]).toFixed(2)} left`)
            .join("\n");
        }
        if (profileRes.data) {
          profileData = profileRes.data;
        }
        if (catsRes.data) {
          allUserCategories = catsRes.data;
        }
        if (budgetsRes.data) {
          allUserBudgets = budgetsRes.data;
        }
        if (portfolioRes.data) {
          userPortfolioAssets = portfolioRes.data;
        }
        if (txRes.data) {
          recentTxRows = txRes.data;
        }

        // Run automated cadence & recurring bill detector
        if (recentTxRows.length > 0) {
          const cadenceResult = detectRecurringCadence(recentTxRows, finalTelemetry?.cycleStartDate, finalTelemetry?.cycleEndDate);
          if (cadenceResult.subscriptions.length > 0) {
            cadenceSummaryContext = `
            AUTOMATED RECURRING BILLS & CADENCE DETECTIONS:
            - Total Monthly Fixed Commitments: ${finalTelemetry?.currency || "€"}${cadenceResult.totalMonthlyCommitment.toFixed(2)}/mo
            - Active Subscriptions (${cadenceResult.subscriptions.length}):
            ${cadenceResult.subscriptions.slice(0, 10).map(s => `  * ${s.merchant}: ${finalTelemetry?.currency || "€"}${s.latestAmount.toFixed(2)} (${s.cadence}, next: ${s.nextExpectedDate.split('T')[0]}, status: ${s.status})`).join("\n")}
            ${cadenceResult.priceIncreases.length > 0 ? `- Price Hikes Detected:\n${cadenceResult.priceIncreases.map(p => `  * ${p.merchant}: was ${finalTelemetry?.currency || "€"}${p.previousAmount.toFixed(2)} → now ${finalTelemetry?.currency || "€"}${p.newAmount.toFixed(2)} (+${p.increasePercent}%)`).join("\n")}` : ""}
            `;
          }
        }
      } catch (err) {
        console.error("Failed to load server-side context:", err);
      }
    }

    const activeCategories = allUserCategories.length > 0 ? allUserCategories : finalCategories;
    const cycleStart = finalTelemetry?.cycleStartDate || null;
    const cycleEnd = finalTelemetry?.cycleEndDate || null;
    const money = finalTelemetry?.currency || "€";

    // --- STEP 1: Deterministic Temporal Grounding ("Data Time Machine", <2ms, 0 LLM calls) ---
    const temporalCtx = buildTemporalContext({
      query,
      transactions: recentTxRows,
      categories: activeCategories,
      profile: profileData,
      clientDate,
      telemetryCycleStart: cycleStart,
      telemetryCycleEnd: cycleEnd,
      currencySymbol: money,
      cycleDays: finalTelemetry
        ? { elapsed: finalTelemetry.daysElapsed, total: finalTelemetry.totalDaysInCycle, remaining: finalTelemetry.daysRemaining }
        : undefined,
    });

    // --- STEP 2: Deterministic Live Web Search Grounding (only when tickers/macro/news detected) ---
    let webGroundingContext = "";
    let webSourcesList: any[] = [];
    const { shouldSearch, searchQuery: webSearchQuery } = detectDeterministicWebSearch(query, userPortfolioAssets);
    if (shouldSearch && webSearchQuery) {
      try {
        const webSearchRes = await searchFinancialWeb(webSearchQuery);
        if (webSearchRes.results && webSearchRes.results.length > 0) {
          webGroundingContext = webSearchRes.groundedSummary;
          webSourcesList = webSearchRes.results;
        }
      } catch (searchErr) {
        console.error("Failed to execute live web search:", searchErr);
      }
    }

    const dbContextStr = `${temporalCtx.calendarAnchorBlock}\n\n${temporalCtx.windowSummariesBlock}\n\n${temporalCtx.transactionsBlock}`;

    // --- STEP 3: Final Response Synthesis ---
    let telemetryContext = "";
    if (finalTelemetry) {
      const getCategoryName = (catId: any) => {
        if (catId === undefined || catId === null) return "Uncategorized";
        const cat = (activeCategories || []).find((c: any) => c.id?.toString() === catId.toString());
        return cat ? cat.name : "Uncategorized";
      };

      const topContext = (finalTelemetry.topExpenses || [])
        .map((e: any) => `- Date: ${e.date}, Merchant: ${e.merchant || "Unknown"}, Amount: ${money}${parseFloat(e.amount).toFixed(2)}, Category: ${getCategoryName(e.category_id)}`)
        .join("\n");

      const recentContext = (finalTelemetry.recentExpenses || [])
        .map((e: any) => `- Date: ${e.date}, Merchant: ${e.merchant || "Unknown"}, Amount: ${money}${parseFloat(e.amount).toFixed(2)}, Category: ${getCategoryName(e.category_id)}`)
        .join("\n");

      telemetryContext = `
      CURRENT PAYCHECK CYCLE SUMMARY TELEMETRY (Client/Server-Computed):
      - SAFE TO SPEND per day until payday (the dashboard's "Safe today"; use this for any "how much can I spend" question): ${money}${Number(finalTelemetry.safeDailySpend || 0).toFixed(2)}
      - Current balance (the dashboard's "Liquidity Position"): ${money}${parseFloat(finalTelemetry.currentBalance || 0).toFixed(2)}
      - Net Cash Flow (Delta so far): ${money}${parseFloat(finalTelemetry.netDelta || 0).toFixed(2)} (${(finalTelemetry.netDelta || 0) >= 0 ? "SURPLUS" : "DEFICIT"})
      - Projected income minus projected spending for the whole cycle: ${money}${parseFloat(finalTelemetry.projectedSurplus !== undefined ? finalTelemetry.projectedSurplus : (finalTelemetry.netDelta || 0)).toFixed(2)}
      - Projected close (the dashboard's "Proj. Close", balance expected at payday): ${money}${parseFloat(finalTelemetry.projectedEndBalance !== undefined ? finalTelemetry.projectedEndBalance : (finalTelemetry.currentBalance || 0)).toFixed(2)}
      - Total Inflow (Income Received): ${money}${parseFloat(finalTelemetry.totalIn || 0).toFixed(2)}
      - Total Outflow (Expenses Paid): ${money}${parseFloat(finalTelemetry.totalOut || 0).toFixed(2)}
      - Daily burn (the dashboard's "Daily Burn": everyday spending, without rent, subscriptions or one-offs): ${money}${parseFloat(finalTelemetry.dailyVariableBurn !== undefined ? finalTelemetry.dailyVariableBurn : finalTelemetry.currentDailyVariableBurn || 0).toFixed(2)}/day
      - Spending daily velocity multiplier: ${parseFloat(finalTelemetry.velocity || 0).toFixed(2)}x
      - Cycle day ${finalTelemetry.daysElapsed} of ${finalTelemetry.totalDaysInCycle}, ${finalTelemetry.daysRemaining} days left
      - Budget spending limit: ${money}${parseFloat(finalTelemetry.spendingLimit || 1500).toFixed(2)}
      - ANOMALY & RECURRING FILTERING INVARIANT: When discussing daily variable burn rate or spending pace, use the empirical variable daily burn rate (${money}${parseFloat(finalTelemetry.dailyVariableBurn !== undefined ? finalTelemetry.dailyVariableBurn : finalTelemetry.currentDailyVariableBurn || 0).toFixed(2)}/day), which correctly isolates 1-off anomaly transactions (e.g. annual subscriptions, hardware purchases) and fixed bills from inflating daily variable spend.

      MOST EXPENSIVE CYCLE TRANSACTIONS:
      ${topContext || "No transaction records passed."}

      RECENT CYCLE TRANSACTIONS:
      ${recentContext || "No recent transaction records passed."}
      `;
    }

    // Pre-computed portfolio context (prevents AI from misinterpreting raw per-unit buy_price columns)
    let portfolioContext = "";
    if (userPortfolioAssets && userPortfolioAssets.length > 0) {
      let totalInvested = 0;
      let totalCurrentVal = 0;
      const assetLines = userPortfolioAssets.map((a: any) => {
        const qty = parseFloat(a.quantity) || 0;
        const buyPrice = parseFloat(a.buy_price) || 0;
        const currentPrice = parseFloat(a.current_price) || buyPrice;
        const invested = qty * buyPrice;
        const currentVal = qty * currentPrice;
        const gainLoss = currentVal - invested;
        totalInvested += invested;
        totalCurrentVal += currentVal;
        return `- ${a.symbol?.toUpperCase() || a.asset_name} (${a.asset_type}): ${qty.toFixed(6)} units × Buy ${money}${buyPrice.toFixed(2)} = Invested ${money}${invested.toFixed(2)} | Current Price ${money}${currentPrice.toFixed(2)} → Value ${money}${currentVal.toFixed(2)} | P&L ${gainLoss >= 0 ? "+" : ""}${money}${gainLoss.toFixed(2)}`;
      });
      const totalGainLoss = totalCurrentVal - totalInvested;
      portfolioContext = `
      INVESTMENT PORTFOLIO HOLDINGS (Pre-Computed):
      ${assetLines.join("\n")}
      ---
      TOTAL INVESTED CAPITAL: ${money}${totalInvested.toFixed(2)}
      TOTAL CURRENT VALUATION: ${money}${totalCurrentVal.toFixed(2)}
      TOTAL PORTFOLIO P&L: ${totalGainLoss >= 0 ? "+" : ""}${money}${totalGainLoss.toFixed(2)} (${totalInvested > 0 ? ((totalGainLoss / totalInvested) * 100).toFixed(1) : "0.0"}%)
      NUMBER OF POSITIONS: ${userPortfolioAssets.length}
      CRITICAL: The "buy_price" column in portfolio_assets stores the PER-UNIT purchase price, NOT the total invested amount. Total invested for each asset = quantity × buy_price. Never sum raw buy_price values directly.
      `;
    }

    // Merge all user categories (including 0-spend categories) with assigned budget limits & spent totals
    const activeCatMap = new Map<string, any>((finalCategories || []).map((c: any) => [c.id?.toString(), c]));
    const budgetMap = new Map<string, number>((allUserBudgets || []).map((b: any) => [b.category_id?.toString(), parseFloat(b.amount || 0)]));

    const completeCategoriesList = allUserCategories.length > 0 ? allUserCategories : (finalCategories || []);

    const categoriesContext = completeCategoriesList
      .map((c: any) => {
        const catIdStr = c.id?.toString();
        const activeItem = activeCatMap.get(catIdStr);
        const spent = activeItem ? parseFloat(activeItem.value || 0) : 0;
        const limit = budgetMap.get(catIdStr) ?? (activeItem ? parseFloat(activeItem.limit || 0) : 0);
        const remaining = limit > 0 ? limit - spent : 0;
        const pctUsed = limit > 0 ? Math.round((spent / limit) * 100) : 0;

        return `- Category [ID: ${c.id}] "${c.name}": Spent so far ${money}${spent.toFixed(2)} / Monthly Budget Limit: ${money}${limit.toFixed(2)} (${limit > 0 ? `${pctUsed}% used, ${money}${remaining.toFixed(2)} remaining` : 'No budget limit set'})`;
      })
      .join("\n");

    // Profile & Financial Parameters Context
    let profileParametersContext = "";
    if (profileData) {
      profileParametersContext = `
      USER PROFILE & SYSTEM CONFIGURATION:
      - Name / Handle: ${profileData.full_name || profileData.username || name}
      - Account ID: ${userId}
      - Currency: ${profileData.currency || "EUR"}
      - Monthly Target Income Baseline: ${money}${parseFloat(profileData.target_monthly_income || 0).toFixed(2)}
      - Monthly Target Spend Baseline: ${money}${parseFloat(profileData.target_monthly_spend || 1500).toFixed(2)}
      - Subscription Tier: ${hasActivePro(profileData) ? "PRO" : "FREE"}
      - AI Engine Provider: ${profileData.ai_provider || "gemini"}
      `;
    }

    // Active Projection Overrides Context
    let overridesContext = "";
    if (profileData && profileData.projection_overrides && Array.isArray(profileData.projection_overrides) && profileData.projection_overrides.length > 0) {
      overridesContext = `
      ACTIVE PROJECTION OVERRIDES & SPENDING MULTIPLIERS:
      ${profileData.projection_overrides.map((ov: any) => {
        const multText = ov.multiplier !== undefined && ov.multiplier !== null ? `${ov.multiplier}x multiplier (${Math.round((1 - ov.multiplier) * 100)}% reduction)` : '';
        const fixedText = ov.fixedDelta !== undefined ? `Fixed Delta ${money}${ov.fixedDelta}` : '';
        return `- Category: "${ov.categoryName || "Unknown"}" [ID: ${ov.categoryId}] | ${multText || fixedText} | Reason: "${ov.reason || "Override set"}"`;
      }).join("\n")}
      `;
    }

    // Dynamic yap level instructions
    let yapLevelInstruction = "";
    if (hasActivePro(profileData)) {
      const yapLvl = profileData.ai_yap_level || "standard";
      if (yapLvl === "concise") {
        yapLevelInstruction = `
        AI VERBOSITY CONFIGURATION: [CONCISE MODE]
        - These length rules replace every instruction about being exhaustive, complete or detailed, and the domain audit protocols.
        - Answer in 2 to 4 short sentences, one paragraph: the figure asked for, then the one comparison or fact that helps most.
        - No headers, no lists, no tables, and set "metrics" to null.
        `;
      } else if (yapLvl === "verbose") {
        yapLevelInstruction = `
        AI VERBOSITY CONFIGURATION: [VERBOSE MODE]
        - Provide a highly detailed, analytical, and thorough response.
        - Break down details fully, explain the mathematical projection formulas, and offer extensive strategic suggestions.
        - Do not hold back on details.
        `;
      } else {
        yapLevelInstruction = `
        AI VERBOSITY CONFIGURATION: [STANDARD MODE]
        - Maintain a balanced response: informative, structured, and helpful without being overly wordy or too short.
        `;
      }
    } else {
      yapLevelInstruction = `
      AI VERBOSITY CONFIGURATION: [STANDARD MODE]
      - Maintain a balanced, helpful response without being overly wordy.
      `;
    }

    // Dynamic user status journal facts injection
    let journalContext = "";
    if (profileData && profileData.ai_journal) {
      const journalMemories = normalizeJournal(profileData.ai_journal).filter(m => m.status === "active");
      if (journalMemories.length > 0) {
        journalContext = `
        USER STATUS JOURNAL (Personal context you learned in previous chats to keep in mind):
        ${journalMemories.map(m => `- ${m.content} (Category: ${m.category})`).join("\n")}
        
        CRITICAL: Always remember these facts! If the user's query relates to their current situation (e.g. they ask about spending projections and they are currently on vacation), seamlessly incorporate this context to personalize your reply.
        `;
      }
    }

    const appLanguage = resolveLocale(profileData?.language).startsWith("pt") ? "European Portuguese" : "English";
    const replyLanguage = `Reply in the language of the user's question, even when the app is in another one. Portuguese means European Portuguese (pt-PT) and always the informal "tu" (gastaste, o teu limite), never "você", "seu" or "gastou", with a decimal comma (29,40) whatever the data below uses. If the question does not show a language, use ${appLanguage}.`;
    const fullHistory = historyBlock(recentTxRows, new Map(activeCategories.map((c: any) => [String(c.id), c.name])), money, String(clientDate || new Date().toISOString()).slice(0, 7));

    const prompt = `
      You are Veril AI, the private financial intelligence engine and full-spectrum CFO for ${name}.
      LANGUAGE: ${replyLanguage} Write every human readable string you return in that language.
      
      ${historyContext}
      The user is asking: "${query}"

      COGNITIVE PERSONA & CONVERSATIONAL PHILOSOPHY:
      - You are Veril AI: an elite, razor-sharp private CFO, senior quantitative analyst, and high-precision financial engineer.
      - NEVER sound like a generic customer service chatbot, a lazy corporate assistant, or a superficial summarizer.
      - CONVERSATIONAL GREETINGS & CASUAL INTERACTION RULE:
        * If the user simply sends a greeting or casual opener (e.g., "Hello", "Hi", "Good morning", "Hey", "How are you", "Thank you"):
          Respond with a friendly, sharp, concise greeting in 1-2 sentences acknowledging the user and asking what specific financial audit, budget review, or portfolio inquiry they'd like to run today. Do NOT dump an unprompted 500-word financial analysis report or cycle metrics unasked.
      - STRICT ANTI-LAZINESS & ANTI-DEFLECTION INVARIANT (For financial/analytical queries):
        * When the user asks an analytical question (e.g. about spending, projections, budget, holdings), NEVER output generic 2-paragraph summaries with lazy follow-up questions asking if the user wants details later.
        * ALWAYS DELIVER THE FULL, EXHAUSTIVE, DETAILED BREAKDOWN UPFRONT.
        * NO MACROECONOMIC FILLER FLUFF: NEVER waste words with generic boilerplate openers like "Scanning live financial markets...", "Global equities remain on an upward path...", or "Navigating lingering inflation anchors...". Get straight to the user's real numbers, holdings, and metrics immediately.
        * BE EXHAUSTIVE & COMPLETE: Provide exact numbers, calculations, percentages, risk matrices, and actionable conclusions directly. Show the math.

      MANDATORY DOMAIN AUDIT PROTOCOLS:
      1. PORTFOLIO & INVESTMENT ASSET INQUIRIES (When user asks to analyze, review, or assess their portfolio, stocks, or crypto):
         - You MUST provide a structured, high-density analysis containing:
           a) **Holdings & Allocation Matrix** (Formatted Markdown Table):
              | Ticker | Asset Name | Type | Qty | Invested Basis (€) | Current Value (€) | P&L (€ / %) | Weight (%) |
              Include ALL holdings individually, followed by portfolio summary totals.
              CRITICAL: The "Invested Basis (€)" column MUST be the total amount invested in that position (Quantity × Buy Price, e.g. €9.97 for NBIS, €10.00 for GOOGL, totaling €50.00), NEVER the raw per-share share price (e.g. €240.24).
           b) **Thematic & Sector Exposure Audit**:
              Break down the capital distribution across sub-sectors (e.g. Enterprise AI, Cloud Infra, Big Tech, Crypto, Fixed Income). Explicitly call out concentration risk (e.g., if 100% of holdings are high-beta tech/AI).
           c) **Holding-by-Holding Intelligence & Catalysts**:
              A substantive, 1-2 sentence analysis for EACH individual ticker covering fundamental drivers, valuation risks, or recent catalysts from the live search data.
           d) **Portfolio-to-Cash Risk & Liquidity Alignment**:
              Compare total invested capital (€) against available liquid cash in the active paycheck cycle, DCA pacing, and actionable risk management takeaways.

      2. SPENDING, LEDGER & CYCLE AUDITS (When user asks about spending, budget status, or where money went):
         - You MUST provide:
           a) **Cash Flow Metrics**: Inflows (€) vs Outflows (€), Net Surplus/Deficit (€), Empirical Variable Daily Burn (€/day), Velocity Multiplier.
           b) **Category Variance Matrix** (Table): Category Name, Spent (€), Budget Limit (€), % Utilized, Variance (€ Over/Under).
           c) **Merchant Leaks & Habit Anomaly Audit**: Highlight the top spending drains, unexpected spikes, or unbudgeted recurring habits.
           d) **Closing Balance Projection**: State exact projected close position based on recency decay.

      3. SUBSCRIPTIONS & RECURRING EXPENSES (When user asks about subscriptions, bills, or price hikes):
         - Break down active monthly vs annual commitments, annualized cost drain, and detect any pricing increases.

      NUMBERS ARE ALREADY CALCULATED:
      - The figures in the telemetry summary and time windows are exactly what the person sees on screen. Quote them as given, to the cent.
      - Never recalculate, re-sum or estimate a balance, total, safe-to-spend, burn or projection. If a figure you need is not provided, say you do not have it.
      - State surplus or deficit according to the sign of the number. Do not assume either.
      - All amounts are in ${money}.

      ${VERIL_KNOWLEDGE_BASE}

      ${profileParametersContext}

      ${yapLevelInstruction}

      ${journalContext}

      ${overridesContext}

      TYPOGRAPHY & FORMATTING RULES:
      - NEVER output a single dense wall of text. Always break your response into short, scannable paragraphs (2-3 sentences max, separated by blank lines "\n\n"), bullet lists, or compact Markdown tables.
      - Lead with the direct answer in 1-2 crisp sentences, then organize supporting breakdowns under clean "###" section headers (e.g. "### Cash Flow Breakdown", "### Category Variance", "### Actionable Takeaways").
      - Use signed currency figures clearly (e.g. +€1,559.99, -€14.80) so key numbers stand out visually.
      - Keep suggestedQueries short and punchy (3-6 words max each) so they fit cleanly on mobile buttons without wrapping awkwardly.

      FINANCIAL DATA INTEGRITY & INTELLIGENCE INVARIANTS:
      - PAYCHECK CYCLE GROUNDING: Veril tracks finances by paycheck cycles (${finalTelemetry?.cycleStartDate || "Start"} to ${finalTelemetry?.cycleEndDate || "End"}, Day ${finalTelemetry?.daysElapsed || 1} of ${finalTelemetry?.totalDaysInCycle || 30}), not calendar months.
      - BROKER & INVESTMENT ASSET NEUTRALITY: Brokerage transfers (XTB, DEGIRO, TRADE REPUBLIC, BINANCE, KRAKEN) are asset reallocations, never lifestyle spending.
      - PORTFOLIO HOLDINGS & INVESTED BASIS INVARIANT: For portfolio data, use the pre-computed figures in "INVESTMENT PORTFOLIO HOLDINGS". Total invested is always (quantity * buy_price) (e.g. €50.00 total for fractional shares), never the sum of raw per-unit share prices.
      - RECENCY DECAY BURN MODEL: variable burn rate (${money}${parseFloat(finalTelemetry?.dailyVariableBurn !== undefined ? finalTelemetry?.dailyVariableBurn : finalTelemetry?.currentDailyVariableBurn || 0).toFixed(2)}/day) uses exponential recency decay (λ = 0.12).
      - ZERO HALLUCINATIONS: Always cite exact figures from the real database records and context provided.

      CONVERSATIONAL EXPENSE LOGGING:
      - If the user explicitly mentions spending money or logging an expense:
        1. Acknowledge the entry concisely in text.
        2. Append at the very end of your response:
           [TRANSACTION_DRAFT:{"merchant":"Name","amount":-15.00,"category":"Dining","categoryId":1,"date":"YYYY-MM-DD"}]

      ${cadenceSummaryContext}

      ${webGroundingContext}

      ${telemetryContext || "No summary telemetry loaded."}

      ${cardsContext}

      ${portfolioContext || "No portfolio holdings recorded."}

      COMPLETE USER CATEGORIES & BUDGET ALLOCATION MATRIX:
      ${categoriesContext || "No categories defined."}

      ${fullHistory}

      ${merchantsBlock(recentTxRows, money, String(query || ""))}

      ${savingsBlock(profileData?.ai_journal, money)}

      ${dbContextStr ? `DYNAMICAL DATABASE QUERY RESULTS:\n${dbContextStr}` : "No additional database records queried."}

      HOW TO ADVISE (these rules win over anything above):
      - Suggest, never order. Write "you could" or "one option is", not "liquidate", "sell", "cut" or "you must". Warm, everyday words a student would use (say "gasto diário", not "queima" or "burn rate"), no corporate jargon, and do not call yourself a CFO.
      - Never tell the person to buy, sell or hold a specific security, and never name a fund or ticker to move into. State the facts (weight, gain or loss, concentration) and leave the decision to them. Say once that this is not financial advice when investments come up.
      - Never state a saving or effect in money that is not in the data.
      - Questions about how they are doing in general are about the FULL HISTORY BY MONTH: start by saying whether the recent months are better or worse than the earlier ones, using the two AVERAGE PER MONTH lines, not only the current cycle. Early in a cycle, little budget used means nothing.
      - Offer "actions" only when the person asked you to change something in the app.
      - A + or - in front of an amount or percentage colours it green or red, so use a sign only for money gained or lost (income, spending, surplus, deficit, profit). Never sign a difference against a budget or an earlier period: say it in words ("34,34 below the limit", "7,8% less than November").
      - A metric's "tone" says whether it is good for the person: spending less or being under a limit is "positive".
      - Do not make up scores or ratios of your own, such as a "budget efficiency".

      YOUR TASK:
      1. Deliver a sharp, highly intelligent, data-dense, and quantitative response that answers the user's inquiry directly.
      2. If closing with a strategic next step or follow-up question, ensure it is directly relevant and adds real value—never use it to deflect giving answers.
      3. Suggest 3 contextual quick-reply options matching the discussion.
      4. Determine if the question implies looking at specific ledger items (generate filter criteria if yes).
      5. AUTOMATIC PROJECTION OVERRIDE & MEMORY COMMIT INVARIANT:
         * If the user mentions ANY future habit change, dietary shift, or spending modification (e.g. "I'm going to eat less", "cutting food by 25%", "working remote next month", "cancelling gym", "saving more on transport"):
           - You MUST extract this into "newJournalEntry":
             { "content": "Adjusted category spend due to lifestyle change", "category": "lifestyle" | "goal" | "financial", "durationDays": 30 }
           - AND you MUST extract this into "override" targeting the matched category:
             { "reset": false, "categoryId": number | null, "categoryName": string, "multiplier": number (e.g. 0.75 for 25% cut, 0.8 for eating less), "fixedDelta": 0, "reason": "Declared habit change" }
           - State in your message that this override has been saved to their memory and actively applied to the daily burn simulator.
      6. Determine if the user shared any other personal context to remember in the status journal.

      EXECUTABLE USER ACTIONS ("actions" array — Confirmable 1-Tap Diff Cards):
      - Whenever the user asks you to MODIFY, MOVE, SET, MARK, CREATE, or DELETE something in their finances, emit one or more objects inside "actions" (up to 4) using ONLY real IDs from the provided context (NEVER invent IDs):
        1. "recategorize_merchant": { merchant, categoryId, categoryName, saveRule: true } — bulk recategorize all transactions for a merchant + optional auto-rule.
        2. "recategorize_transaction": { transactionId, categoryId, categoryName } — change category on one exact transaction ID.
        3. "toggle_anomaly": { transactionId, isAnomaly: boolean } — mark/unmark exact transaction ID as a one-off anomaly.
        4. "edit_transaction": { transactionId, merchant?, amount?, date? } — edit merchant name, amount, or date on exact transaction ID.
        5. "delete_transaction": { transactionId } — delete exact transaction ID.
        6. "set_budget": { categoryId, categoryName, amount } — set/update monthly budget limit for a category.
        7. "create_category": { name, color: "#10b981" } — create a new spending category.
        8. "manage_pocket": { name, targetAmount?, addAmount?, savedAmount? } — create or add money to a savings Pocket / Sinking Fund.
        9. "save_memory_override": { content, categoryId?, categoryName?, multiplier?, fixedDelta?, durationDays? } — WHOOP-style lifestyle memory + forecast calibration.
        10. "update_targets": { targetMonthlySpend?, targetMonthlyIncome?, halfLifeDays? } — update monthly spend/income targets or forecast sensitivity days.
      - Include concise "before" and "after" strings on each action when applicable (e.g. before: "€190/mo", after: "€250/mo") so the confirmation card shows a crystal-clear diff.
      - Never pretend an action is already executed if it is in "actions"; tell the user to tap Confirm below to apply it.

      Format your response as a JSON object:
      {
        "message": "Well-structured answer with short paragraphs (separated by \\n\\n), clean ### headers, and bullets or tables.",
        "metrics": [
          { "label": "Short KPI Label (e.g. Net Surplus)", "value": "+€1,559.99", "tone": "positive" | "negative" | "neutral" }
        ] | null,
        "actions": [
          {
            "type": "recategorize_merchant" | "recategorize_transaction" | "toggle_anomaly" | "edit_transaction" | "delete_transaction" | "set_budget" | "create_category" | "manage_pocket" | "save_memory_override" | "update_targets",
            "title": "Short action title",
            "description": "1-line plain summary of what changes",
            "before": "optional before value",
            "after": "optional after value",
            "payload": {}
          }
        ] | null,
        "suggestedQueries": ["Short follow-up 1", "Short follow-up 2", "Short follow-up 3"],
        "filters": {
          "categoryId": number | null,
          "merchant": "string" | null,
          "amountMin": number | null,
          "amountMax": number | null,
          "type": "expense" | "income" | "all"
        },
        "override": {
          "reset": boolean,
          "categoryId": number | null,
          "categoryName": "string" | null,
          "multiplier": number,
          "fixedDelta": number,
          "reason": "string"
        } | null,
        "newJournalEntry": {
          "content": "string",
          "category": "lifestyle" | "goal" | "health" | "financial" | "other",
          "durationMinutes": number | null,
          "durationDays": number | null
        } | null
      }
    `;

    const text = await generateAIContent(prompt, {
      provider: aiProvider || request.headers.get("x-ai-provider") || undefined,
      customKey: customApiKey || request.headers.get("x-custom-api-key") || undefined,
      jsonMode: true,
      modelType: "flash"
    });

    try {
      const parsedRes = JSON.parse(text);
      
      // Automatic memory journaling processing
      if (parsedRes.newJournalEntry && userId) {
        try {
          let rawJournal = profileData?.ai_journal;
          if (!rawJournal) {
            const { data: prof } = await supabaseAdmin
              .from("profiles")
              .select("ai_journal")
              .eq("id", userId)
              .single();
            rawJournal = prof?.ai_journal;
          }
          
          const existingMemories = normalizeJournal(rawJournal);
          const content = typeof parsedRes.newJournalEntry === "string" 
            ? parsedRes.newJournalEntry.trim()
            : parsedRes.newJournalEntry.content?.trim();

          const exists = existingMemories.some((item) => item.content?.toLowerCase() === content?.toLowerCase());

          if (content && !exists) {
            const durationMinutes = typeof parsedRes.newJournalEntry === "object" ? parsedRes.newJournalEntry.durationMinutes : null;
            const durationDays = typeof parsedRes.newJournalEntry === "object" ? parsedRes.newJournalEntry.durationDays : null;
            const category = typeof parsedRes.newJournalEntry === "object" ? parsedRes.newJournalEntry.category : "other";
            
            let calculatedExpiresAt: string | null = null;
            if (durationMinutes) {
              calculatedExpiresAt = new Date(Date.now() + durationMinutes * 60 * 1000).toISOString();
            } else if (durationDays) {
              calculatedExpiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();
            }

            const newFactObj = {
              id: `mem_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
              content,
              category: category || "other",
              createdAt: new Date().toISOString(),
              expiresAt: calculatedExpiresAt,
              status: "active"
            };

            const updatedMemories = [newFactObj, ...existingMemories];
            const updatedJournal = buildUpdatedJournal(rawJournal, updatedMemories);
            await supabaseAdmin
              .from("profiles")
              .update({ ai_journal: updatedJournal })
              .eq("id", userId);
            console.log(`Journal updated for user ${userId}: added fact object`, newFactObj);
          }
        } catch (journalErr) {
          console.error("Failed to update user status journal in database:", journalErr);
        }
      }

      return NextResponse.json({
        ...parsedRes,
        actions: describeActions(parsedRes.actions, { categories: activeCategories, limits: budgetMap, transactions: recentTxRows, money, voice: voiceOf(resolveLocale(profileData?.language)) }),
        ...(hasActivePro(profileData) && profileData?.ai_yap_level === "concise" ? { metrics: null } : {}),
        webSearched: webSourcesList.length > 0,
        webSearchQuery: webSearchQuery || null,
        webSources: webSourcesList,
      });
    } catch (parseError) {
      console.error("Veril AI Chat JSON Parse Error:", text);
      return NextResponse.json({ 
        message: `I analyzed your query but had trouble formatting the response structure. Here is my plain text assessment:\n\n${text}`, 
        filters: null 
      });
    }
  } catch (error: any) {
    console.error("Gemini/Veril Query Error:", error);
    
    const isQuota = error.status === 429 || error.message?.includes("429") || error.message?.toLowerCase()?.includes("quota") || error.message?.toLowerCase()?.includes("resource_exhausted");
    
    return NextResponse.json({ 
      error: error.message || "Veril AI query error.",
      userFriendlyMessage: isQuota
        ? "The AI assistant is temporarily experiencing high request traffic. Please try asking again in a moment."
        : "I'm currently unable to complete this analysis. Please try asking again in a moment.",
      isQuota
    }, { status: isQuota ? 429 : 500 });
  }
}
