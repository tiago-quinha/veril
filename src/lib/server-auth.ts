import { createClient as createServerCookieClient } from "./supabase-server";
import { getAdminClient } from "./supabase-admin";
import { hasProAccess } from "./pro-access";
import { monthKey, usageThisMonth } from "./ai-quota";
import { allowDaily, cleanApiKey, ownKeyCovers } from "./ai-access";
import { DEMO_BLOCKED_MESSAGE, isDemoUser } from "./demo";

export async function isUserPro(req?: Request): Promise<boolean> {
  try {
    let user: any = null;
    const supabaseAdmin = getAdminClient();

    // 1. Check for Authorization header bearer token
    const authHeader = req?.headers.get("Authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.substring(7).trim();
      const { data } = await supabaseAdmin.auth.getUser(token);
      user = data?.user;
    }

    // 2. Fallback to session cookies if no bearer token found
    if (!user) {
      const supabaseClient = await createServerCookieClient();
      const { data } = await supabaseClient.auth.getUser();
      user = data?.user;
    }

    if (!user) return false;

    // Fetch user profile subscription tier using admin client to ensure RLS consistency
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    return hasProAccess(profile);
  } catch (error) {
    console.error("Error verifying user subscription status on server:", error);
    return false;
  }
}

export async function verifyAndConsumeQuota(req?: Request, opts: { ownKeyProviders?: string[] } = {}): Promise<{ 
  allowed: boolean; 
  isPro: boolean; 
  reason?: string;
  customApiKey?: string;
  aiProvider?: string;
  userId?: string;
}> {
  try {
    let user: any = null;
    const supabaseAdmin = getAdminClient();

    // 1. Resolve Auth context
    const authHeader = req?.headers.get("Authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.substring(7).trim();
      const { data } = await supabaseAdmin.auth.getUser(token);
      user = data?.user;
    }

    if (!user) {
      const supabaseClient = await createServerCookieClient();
      const { data } = await supabaseClient.auth.getUser();
      user = data?.user;
    }

    if (!user) {
      return { allowed: false, isPro: false, reason: "Authentication session expired. Please log in." };
    }

    // Demo accounts show PRO screens but never call a paid model.
    if (isDemoUser(user)) {
      return { allowed: false, isPro: false, reason: DEMO_BLOCKED_MESSAGE };
    }

    // 2. Fetch profile quota status using admin client
    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    if (profileError) {
      console.error("[verifyAndConsumeQuota] Profile query error:", profileError);
    }

    const isPro = hasProAccess(profile);

    // Immediate gate: Free tier does not have access to AI
    if (!isPro) {
      return { 
        allowed: false, 
        isPro: false, 
        reason: "AI features are exclusive to Veril PRO. Please upgrade your subscription to access financial intelligence models." 
      };
    }

    const customKey = cleanApiKey(profile?.custom_api_key);
    const aiProvider = (profile?.ai_provider || "").trim();

    // 3. Bypass quotas if using a personal key (unmetered by host)
    if (ownKeyCovers(customKey, aiProvider, opts.ownKeyProviders)) {
      return { 
        allowed: true, 
        isPro: true, 
        userId: user.id, 
        customApiKey: customKey, 
        aiProvider: aiProvider || undefined 
      };
    }

    // 4. Validate quota limit (PRO users get 300 queries by default)
    const usage = usageThisMonth(profile);
    const limit = profile?.ai_quota_limit ?? 300;

    if (usage >= limit) {
      return {
        allowed: false,
        isPro: true,
        reason: `Monthly AI Quota Exceeded (${usage}/${limit} consumed). Configure a custom API key in System Settings for unlimited access.`
      };
    }

    // 5. Record request consumption. A new month starts the count again.
    try {
      if (profile?.ai_quota_month !== monthKey()) {
        await supabaseAdmin
          .from("profiles")
          .update({ ai_quota_usage: 1, ai_quota_month: monthKey() })
          .eq("id", user.id);
      } else {
        await supabaseAdmin.rpc("increment_ai_quota", { p_user_id: user.id, p_amount: 1 });
      }
    } catch (err) {
      console.error("[verifyAndConsumeQuota] Could not record usage:", err);
    }

    return { 
      allowed: true, 
      isPro: true, 
      userId: user.id,
      customApiKey: undefined,
      aiProvider: undefined
    };
  } catch (error) {
    console.error("Error verifying AI quota consumption:", error);
    return { allowed: false, isPro: false, reason: "Quota verification server error." };
  }
}

/**
 * Bank notifications are classified by AI without anyone asking, so they do not eat the
 * monthly quota. Demo accounts never reach a paid model, and each person has a daily cap.
 */
export async function mayClassifyNotification(userId: string): Promise<boolean> {
  const { data } = await getAdminClient().auth.admin.getUserById(userId);
  if (!data?.user || isDemoUser(data.user)) return false;
  return allowDaily(`notification:${userId}`, 60);
}
