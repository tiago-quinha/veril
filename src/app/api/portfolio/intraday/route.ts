import { NextResponse } from "next/server";
import { createClient as createServerCookieClient } from "@/lib/supabase-server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getAdminClient } from "@/lib/supabase-admin";
import { isDemoUser } from "@/lib/demo";
import { buildIntraday } from "@/lib/portfolio-intraday";

async function getAuthUser(req: Request) {
  let user: any = null;
  const authHeader = req.headers.get("Authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7);
    const supabaseClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
    );
    const { data } = await supabaseClient.auth.getUser(token);
    user = data?.user;
  }

  if (!user) {
    const supabaseClient = await createServerCookieClient();
    const { data } = await supabaseClient.auth.getUser();
    user = data?.user;
  }

  return user;
}

export async function GET(req: Request) {
  try {
    const user = await getAuthUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Sample prices beside today's real ones would draw a fall that never happened
    if (isDemoUser(user)) return NextResponse.json({ success: true, intradayTicks: [], totalValuation: 0 });

    return NextResponse.json(await buildIntraday(getAdminClient(), user.id));
  } catch (error: any) {
    console.error("Intraday market data handler error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch intraday data" }, { status: 500 });
  }
}
