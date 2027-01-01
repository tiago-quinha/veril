import { NextResponse } from "next/server"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { currentDeviceToken, resetDeviceTokens } from "@/lib/device-auth"
import { getAdminClient } from "@/lib/supabase-admin"

export async function GET() {
  try {
    const supabase = await createServerClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const token = await currentDeviceToken(getAdminClient(), user.id)
    if (!token) {
      return NextResponse.json({ error: "Sync token unavailable" }, { status: 500 })
    }

    return NextResponse.json({ token, userId: user.id })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 })
  }
}

/** Retires every link and phone connected so far. Called when the password changes. */
export async function POST() {
  try {
    const supabase = await createServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    return NextResponse.json({ token: await resetDeviceTokens(getAdminClient(), user.id), userId: user.id })
  } catch (err) {
    console.error("[Sync token] could not reset:", err)
    return NextResponse.json({ error: "Could not disconnect the devices." }, { status: 500 })
  }
}
