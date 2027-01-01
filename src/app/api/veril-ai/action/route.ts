import { dec } from "@/lib/i18n"
import { NextResponse } from "next/server";
import { createClient as createServerCookieClient } from "@/lib/supabase-server";
import { getAdminClient } from "@/lib/supabase-admin";
import { normalizeJournal, buildUpdatedJournal, MemoryItem } from "@/lib/journal-utils";

export type AIActionType =
  | "recategorize_merchant"
  | "recategorize_transaction"
  | "toggle_anomaly"
  | "edit_transaction"
  | "delete_transaction"
  | "set_budget"
  | "create_category"
  | "manage_pocket"
  | "save_memory_override"
  | "update_targets";

export interface AIActionDraft {
  type: AIActionType;
  title: string;
  description: string;
  before?: string;
  after?: string;
  payload: Record<string, any>;
}

async function resolveAuthenticatedUser(request: Request) {
  const supabaseAdmin = getAdminClient();
  const authHeader = request.headers.get("Authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7).trim();
    const { data } = await supabaseAdmin.auth.getUser(token);
    if (data?.user) return data.user;
  }
  const supabaseClient = await createServerCookieClient();
  const { data } = await supabaseClient.auth.getUser();
  return data?.user || null;
}

async function verifyCategoryOwnership(supabaseAdmin: any, userId: string, categoryId: number | null): Promise<boolean> {
  if (categoryId === null) return true;
  if (!Number.isFinite(categoryId)) return false;
  const { data } = await supabaseAdmin
    .from("categories")
    .select("id")
    .eq("id", categoryId)
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data);
}

function escapeLikePattern(str: string): string {
  return str.replace(/[\\%_]/g, (m) => `\\${m}`);
}

async function executeSingleAction(
  supabaseAdmin: any,
  userId: string,
  action: AIActionDraft
): Promise<{ success: boolean; summary: string; affectedCount?: number; error?: string }> {
  const p = action.payload || {};

  switch (action.type) {
    // 1. Bulk recategorize all transactions matching a merchant + optional auto-rule
    case "recategorize_merchant": {
      const merchant = String(p.merchant || "").trim();
      const categoryId = p.categoryId !== null && p.categoryId !== undefined ? Number(p.categoryId) : null;
      if (merchant.length < 2) return { success: false, summary: "", error: "Merchant name must be at least 2 characters." };
      if (!(await verifyCategoryOwnership(supabaseAdmin, userId, categoryId))) {
        return { success: false, summary: "", error: "Forbidden category reference." };
      }

      const safeMerchantPattern = `%${escapeLikePattern(merchant)}%`;
      const { data: updated, error } = await supabaseAdmin
        .from("tracker_expense")
        .update({ category_id: categoryId })
        .eq("user_id", userId)
        .ilike("merchant", safeMerchantPattern)
        .select("id");

      if (error) return { success: false, summary: "", error: error.message };

      let ruleSaved = false;
      if (p.saveRule && categoryId) {
        const { data: existingRule } = await supabaseAdmin
          .from("merchant_rules")
          .select("id")
          .eq("user_id", userId)
          .ilike("keyword", escapeLikePattern(merchant))
          .maybeSingle();

        if (existingRule) {
          await supabaseAdmin
            .from("merchant_rules")
            .update({ category_id: categoryId })
            .eq("id", existingRule.id)
            .eq("user_id", userId);
          ruleSaved = true;
        } else {
          const { error: ruleErr } = await supabaseAdmin
            .from("merchant_rules")
            .insert({ user_id: userId, keyword: merchant, category_id: categoryId });
          if (!ruleErr) ruleSaved = true;
        }
      }

      const count = updated?.length || 0;
      const catLabel = p.categoryName || (categoryId ? `Category #${categoryId}` : "Uncategorized");
      return {
        success: true,
        affectedCount: count,
        summary: `Moved ${count} "${merchant}" transaction${count === 1 ? "" : "s"} to ${catLabel}${ruleSaved ? " & saved auto-rule" : ""}.`,
      };
    }

    // 2. Recategorize a single transaction
    case "recategorize_transaction": {
      const txId = p.transactionId;
      const categoryId = p.categoryId !== null && p.categoryId !== undefined ? Number(p.categoryId) : null;
      if (!txId) return { success: false, summary: "", error: "Missing transactionId." };
      if (!(await verifyCategoryOwnership(supabaseAdmin, userId, categoryId))) {
        return { success: false, summary: "", error: "Forbidden category reference." };
      }

      const { error } = await supabaseAdmin
        .from("tracker_expense")
        .update({ category_id: categoryId })
        .eq("id", txId)
        .eq("user_id", userId);

      if (error) return { success: false, summary: "", error: error.message };
      return {
        success: true,
        affectedCount: 1,
        summary: `Updated transaction category to ${p.categoryName || "Uncategorized"}.`,
      };
    }

    // 3. Toggle one-off anomaly flag on a transaction
    case "toggle_anomaly": {
      const txId = p.transactionId;
      const isAnomaly = Boolean(p.isAnomaly);
      if (!txId) return { success: false, summary: "", error: "Missing transactionId." };

      const { error } = await supabaseAdmin
        .from("tracker_expense")
        .update({ is_anomaly: isAnomaly })
        .eq("id", txId)
        .eq("user_id", userId);

      if (error) return { success: false, summary: "", error: error.message };
      return {
        success: true,
        affectedCount: 1,
        summary: isAnomaly
          ? "Marked as one-off anomaly (excluded from daily burn)."
          : "Included back in daily burn rate.",
      };
    }

    // 4. Edit merchant name, amount, or date on a transaction
    case "edit_transaction": {
      const txId = p.transactionId;
      if (!txId) return { success: false, summary: "", error: "Missing transactionId." };

      const updates: Record<string, any> = {};
      if (typeof p.merchant === "string" && p.merchant.trim()) {
        updates.merchant = p.merchant.trim().slice(0, 120);
      }
      if (p.amount !== undefined && p.amount !== null && !isNaN(Number(p.amount))) {
        updates.amount = Number(p.amount);
      }
      if (typeof p.date === "string" && /^\d{4}-\d{2}-\d{2}/.test(p.date)) {
        updates.date = new Date(p.date).toISOString();
      }

      if (Object.keys(updates).length === 0) {
        return { success: false, summary: "", error: "No valid fields to update." };
      }

      const { error } = await supabaseAdmin
        .from("tracker_expense")
        .update(updates)
        .eq("id", txId)
        .eq("user_id", userId);

      if (error) return { success: false, summary: "", error: error.message };
      return { success: true, affectedCount: 1, summary: "Transaction updated." };
    }

    // 5. Delete a specific transaction
    case "delete_transaction": {
      const txId = p.transactionId;
      if (!txId) return { success: false, summary: "", error: "Missing transactionId." };

      const { error } = await supabaseAdmin
        .from("tracker_expense")
        .delete()
        .eq("id", txId)
        .eq("user_id", userId);

      if (error) return { success: false, summary: "", error: error.message };
      return { success: true, affectedCount: 1, summary: "Transaction deleted." };
    }

    // 6. Set or update a monthly budget limit for a category
    case "set_budget": {
      const categoryId = Number(p.categoryId);
      const amount = Number(p.amount);
      if (!categoryId || isNaN(amount) || amount < 0) {
        return { success: false, summary: "", error: "Valid categoryId and positive amount required." };
      }

      const now = new Date();
      const month = Number(p.month) || now.getUTCMonth() + 1;
      const year = Number(p.year) || now.getUTCFullYear();

      const { error } = await supabaseAdmin
        .from("budgets")
        .upsert(
          { user_id: userId, category_id: categoryId, amount, month, year },
          { onConflict: "user_id,category_id,month,year" }
        );

      if (error) return { success: false, summary: "", error: error.message };

      return {
        success: true,
        affectedCount: 1,
        summary: `Set ${p.categoryName || "category"} budget limit to €${dec(amount, 2)}.`,
      };
    }

    // 7. Create a new category
    case "create_category": {
      const name = String(p.name || "").trim().slice(0, 50);
      const color = typeof p.color === "string" && /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : "#10b981";
      if (!name) return { success: false, summary: "", error: "Category name is required." };

      const { error } = await supabaseAdmin
        .from("categories")
        .insert({ user_id: userId, name, color });

      if (error) return { success: false, summary: "", error: error.message };
      return { success: true, affectedCount: 1, summary: `Created category "${name}".` };
    }

    // 8. Create or contribute to a Cash Pocket / Sinking Fund (stored in profiles.ai_journal.pockets)
    case "manage_pocket": {
      const pocketName = String(p.name || "").trim().slice(0, 60);
      if (!pocketName) return { success: false, summary: "", error: "Pocket name is required." };

      const { data: prof, error: profErr } = await supabaseAdmin
        .from("profiles")
        .select("ai_journal")
        .eq("id", userId)
        .single();

      if (profErr) return { success: false, summary: "", error: profErr.message };

      const rawJournal = prof?.ai_journal && typeof prof.ai_journal === "object" && !Array.isArray(prof.ai_journal)
        ? { ...prof.ai_journal }
        : { memories: normalizeJournal(prof?.ai_journal) };

      const existingPockets: any[] = Array.isArray(rawJournal.pockets) ? [...rawJournal.pockets] : [];
      const matchIdx = existingPockets.findIndex(
        (pk) => (pk.name || "").toLowerCase() === pocketName.toLowerCase()
      );

      let summary = "";
      if (matchIdx !== -1) {
        const current = existingPockets[matchIdx];
        const addAmt = Number(p.addAmount) || 0;
        const nextSaved = p.savedAmount !== undefined ? Number(p.savedAmount) : (Number(current.savedAmount) || 0) + addAmt;
        const nextTarget = p.targetAmount !== undefined ? Number(p.targetAmount) : Number(current.targetAmount) || 0;
        existingPockets[matchIdx] = {
          ...current,
          savedAmount: Math.max(0, nextSaved),
          targetAmount: Math.max(0, nextTarget),
        };
        summary = addAmt > 0
          ? `Added €${dec(addAmt, 2)} to "${current.name}" pocket (now €${dec(nextSaved, 2)}).`
          : `Updated "${current.name}" pocket.`;
      } else {
        const targetAmount = Math.max(0, Number(p.targetAmount) || 500);
        const savedAmount = Math.max(0, Number(p.savedAmount) || Number(p.addAmount) || 0);
        existingPockets.push({
          id: `pocket_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: pocketName,
          targetAmount,
          savedAmount,
          targetDate: p.targetDate || undefined,
          color: p.color || "#10b981",
        });
        summary = `Created "${pocketName}" pocket (target €${dec(targetAmount, 2)}).`;
      }

      rawJournal.pockets = existingPockets;
      const { error: updErr } = await supabaseAdmin
        .from("profiles")
        .update({ ai_journal: rawJournal })
        .eq("id", userId);

      if (updErr) return { success: false, summary: "", error: updErr.message };
      return { success: true, affectedCount: 1, summary };
    }

    // 9. WHOOP-style Memory + Projection Override calibration
    case "save_memory_override": {
      const content = String(p.content || "").trim();
      if (!content) return { success: false, summary: "", error: "Memory content is required." };

      const { data: prof, error: profErr } = await supabaseAdmin
        .from("profiles")
        .select("ai_journal, projection_overrides")
        .eq("id", userId)
        .single();

      if (profErr) return { success: false, summary: "", error: profErr.message };

      const existingMemories = normalizeJournal(prof?.ai_journal);
      const durationDays = p.durationDays ? Number(p.durationDays) : null;
      const expiresAt = durationDays ? new Date(Date.now() + durationDays * 86400000).toISOString() : null;
      const memoryId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const newMemory: MemoryItem = {
        id: memoryId,
        content,
        category: p.categoryName || p.category || "lifestyle",
        categoryId: p.categoryId ? Number(p.categoryId) : null,
        createdAt: new Date().toISOString(),
        expiresAt,
        status: "active",
      };

      const updatedJournal = buildUpdatedJournal(prof?.ai_journal, [newMemory, ...existingMemories]);
      const updatePayload: Record<string, any> = { ai_journal: updatedJournal };

      if (p.categoryId && (p.multiplier !== undefined || p.fixedDelta !== undefined)) {
        const existingOverrides: any[] = Array.isArray(prof?.projection_overrides) ? prof.projection_overrides : [];
        const catIdStr = String(p.categoryId);
        const filtered = existingOverrides.filter((o) => String(o.categoryId) !== catIdStr);
        filtered.push({
          id: `ov_${Date.now()}`,
          memoryId,
          categoryId: catIdStr,
          categoryName: p.categoryName || "Category",
          multiplier: p.multiplier !== undefined ? Number(p.multiplier) : 1.0,
          fixedDelta: p.fixedDelta !== undefined ? Number(p.fixedDelta) : 0,
          reason: content,
          expiresAt,
        });
        updatePayload.projection_overrides = filtered;
      }

      const { error: updErr } = await supabaseAdmin
        .from("profiles")
        .update(updatePayload)
        .eq("id", userId);

      if (updErr) return { success: false, summary: "", error: updErr.message };
      return { success: true, affectedCount: 1, summary: `Saved to My Memory & calibrated forecast.` };
    }

    // 10. WHOOP-style Target / Forecast Sensitivity update
    case "update_targets": {
      const updates: Record<string, any> = {};
      const parts: string[] = [];

      if (p.targetMonthlySpend !== undefined && !isNaN(Number(p.targetMonthlySpend))) {
        updates.target_monthly_spend = Math.max(0, Number(p.targetMonthlySpend));
        parts.push(`spending limit €${updates.target_monthly_spend}`);
      }
      if (p.targetMonthlyIncome !== undefined && !isNaN(Number(p.targetMonthlyIncome))) {
        updates.target_monthly_income = Math.max(0, Number(p.targetMonthlyIncome));
        parts.push(`monthly income €${updates.target_monthly_income}`);
      }
      if (p.halfLifeDays !== undefined && !isNaN(Number(p.halfLifeDays))) {
        const days = Math.min(90, Math.max(1, Math.round(Number(p.halfLifeDays))));
        updates.decay_weight = Number((Math.LN2 / days).toFixed(4));
        parts.push(`forecast sensitivity ${days}d`);
      }

      if (Object.keys(updates).length === 0) {
        return { success: false, summary: "", error: "No valid target values provided." };
      }

      const { error } = await supabaseAdmin
        .from("profiles")
        .update(updates)
        .eq("id", userId);

      if (error) return { success: false, summary: "", error: error.message };
      return { success: true, affectedCount: 1, summary: `Updated ${parts.join(" & ")}.` };
    }

    default:
      return { success: false, summary: "", error: `Unsupported action type: ${(action as any).type}` };
  }
}

export async function POST(request: Request) {
  try {
    const user = await resolveAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized. Please sign in again." }, { status: 401 });
    }

    const body = await request.json();
    const actionsList: AIActionDraft[] = Array.isArray(body.actions)
      ? body.actions
      : body.action
        ? [body.action]
        : [];

    if (actionsList.length === 0 || actionsList.length > 10) {
      return NextResponse.json({ error: "Provide between 1 and 10 actions." }, { status: 400 });
    }

    const supabaseAdmin = getAdminClient();
    const results = [];
    for (const act of actionsList) {
      const res = await executeSingleAction(supabaseAdmin, user.id, act);
      results.push({ type: act.type, title: act.title, ...res });
    }

    const allOk = results.every((r) => r.success);
    return NextResponse.json(
      {
        success: allOk,
        results,
        summary: results.map((r) => (r.success ? r.summary : `Failed: ${r.error}`)).join(" "),
      },
      { status: allOk ? 200 : 207 }
    );
  } catch (err: any) {
    console.error("[AI Action API Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to execute AI action." }, { status: 500 });
  }
}
