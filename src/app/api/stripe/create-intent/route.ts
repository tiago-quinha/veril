import { getAdminClient } from "@/lib/supabase-admin"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { stripe, isStripeConfigured } from "@/lib/stripe"
import { BillingError, startSubscription } from "@/lib/billing"
import { NextResponse } from "next/server"

// Starts a monthly PRO subscription and returns the client secret for its first payment.
export async function POST(request: Request) {
  try {
    const supabaseServer = await createServerClient()
    const { data: { user } } = await supabaseServer.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (!isStripeConfigured()) {
      return NextResponse.json(
        { error: "Stripe API keys are not configured in environment settings." },
        { status: 400 }
      )
    }

    // Older app versions asked for the 50% offer here. Refuse rather than charge full price.
    const { isDiscountClaim } = await request.json().catch(() => ({ isDiscountClaim: false }))
    if (isDiscountClaim) {
      return NextResponse.json(
        { error: "Please reload Veril to use this offer. You have not been charged." },
        { status: 409 }
      )
    }

    const supabaseAdmin = getAdminClient()
    const { data: profile, error: profileErr } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single()

    if (profileErr || !profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 })
    }

    return NextResponse.json(await startSubscription(stripe, supabaseAdmin, user, profile))
  } catch (err: any) {
    if (err instanceof BillingError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    console.error("Stripe Create Intent Error:", err)
    return NextResponse.json({ error: err.message || "Failed to start subscription" }, { status: 500 })
  }
}
