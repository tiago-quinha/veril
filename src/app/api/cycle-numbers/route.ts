import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase-server"
import { cache } from "@/lib/cache"
import { calculateServerTelemetry } from "@/lib/server-telemetry"

export const dynamic = "force-dynamic"

/** The signed-in person's current cycle, from the same calculation as the dashboard. */
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    cache.delete(`telemetry:${user.id}:now`)
    return NextResponse.json(await calculateServerTelemetry(supabase, user.id))
  } catch (err) {
    console.error("[Cycle numbers]", err)
    return NextResponse.json({ error: "Could not calculate this cycle." }, { status: 500 })
  }
}
