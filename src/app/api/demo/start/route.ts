import { NextResponse, after } from "next/server"
import { getAdminClient } from "@/lib/supabase-admin"
import { createClient } from "@/lib/supabase-server"
import { createDemoAccount, checkDemoRoom } from "@/lib/demo-server"

export const maxDuration = 30

export async function POST(request: Request) {
  // Browsers send Origin on POST; refuse other sites starting sessions for their visitors.
  const origin = request.headers.get("origin")
  if (origin && new URL(origin).host !== request.headers.get("host")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const supabase = await createClient()
    // Never replace a session that already exists.
    const { data: { user } } = await supabase.auth.getUser()
    if (user) return NextResponse.json({ success: true })

    const admin = getAdminClient()
    const { hasRoom, cleanUp } = await checkDemoRoom(admin)
    after(cleanUp)
    if (!hasRoom) {
      return NextResponse.json({ error: "The demo is busy right now. Please try again later." }, { status: 429 })
    }

    const { error } = await supabase.auth.signInWithPassword(await createDemoAccount(admin))
    if (error) throw error

    const { error: countError } = await admin.from("app_events").insert({ name: "demo_start" })
    if (countError) console.error("[Demo] could not count the start:", countError.message)

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error("[Demo] start failed:", err)
    return NextResponse.json({ error: "Could not start the demo. Please try again." }, { status: 500 })
  }
}
