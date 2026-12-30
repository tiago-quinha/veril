import { NextResponse } from "next/server"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { deriveDeviceWebhookToken } from "@/lib/device-auth"

export async function GET() {
  try {
    const supabase = await createServerClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const token = deriveDeviceWebhookToken(user.id)
    if (!token) {
      return NextResponse.json({ error: "Sync token unavailable" }, { status: 500 })
    }

    return NextResponse.json({ token, userId: user.id })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 })
  }
}
