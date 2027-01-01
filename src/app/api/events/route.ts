import { NextResponse } from "next/server"
import { getAdminClient } from "@/lib/supabase-admin"

// Anonymous download counter: nothing about the visitor is stored.
export async function POST() {
  const { error } = await getAdminClient().from("app_events").insert({ name: "apk_download" })
  if (error) console.error("[Events] insert failed:", error.message)
  return new NextResponse(null, { status: 204 })
}
