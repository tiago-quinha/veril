import { NextResponse } from "next/server"
import { isDeviceTokenValid } from "@/lib/device-auth"
import { resolveLocale } from "@/lib/i18n"
import { buildIntraday } from "@/lib/portfolio-intraday"
import { loadCycleNumbers } from "@/lib/server-telemetry"
import { getAdminClient } from "@/lib/supabase-admin"
import { createClient } from "@/lib/supabase-server"
import { widgetSummary, type PortfolioSummary } from "@/lib/widget-summary"

export const dynamic = "force-dynamic"

/** The phone's widgets carry no cookies: they sign with the device token (see proxy.ts). */
async function signedInUser(req: Request): Promise<string | null> {
  const userId = new URL(req.url).searchParams.get("userId")
  if (userId && await isDeviceTokenValid(getAdminClient(), userId, req.headers.get("x-device-secret"))) return userId
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user?.id ?? null
}

async function portfolioSummary(userId: string): Promise<PortfolioSummary | null> {
  const { intradayTicks } = await buildIntraday(getAdminClient(), userId, { endOnSavedPrice: false })
  const values = intradayTicks.map((tick: any) => tick.valuation).filter((v: number) => v > 0)
  if (values.length < 2) return null
  const total = values[values.length - 1]
  const change = total - values[0]
  // Every third tick is plenty for a line a few centimetres wide
  const points = values.filter((_: number, i: number) => i % 3 === 0 || i === values.length - 1)
  return { total, change, changePct: (change / values[0]) * 100, points }
}

export async function GET(req: Request) {
  const userId = await signedInUser(req)
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const today = new Date()
    const [{ numbers, currencySymbol }, portfolio, { data: profile }] = await Promise.all([
      loadCycleNumbers(getAdminClient(), userId, today),
      portfolioSummary(userId).catch(() => null),
      getAdminClient().from("profiles").select("language").eq("id", userId).maybeSingle(),
    ])
    return NextResponse.json(widgetSummary(numbers, { currency: currencySymbol, language: resolveLocale(profile?.language), today, portfolio }))
  } catch (err) {
    console.error("[Widget]", err)
    return NextResponse.json({ error: "Could not calculate this cycle." }, { status: 500 })
  }
}
