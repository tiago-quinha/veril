import { getAdminClient } from "@/lib/supabase-admin"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { stripe, isStripeConfigured } from "@/lib/stripe"
import { assertNotSubscribed, BillingError, ensureCustomer, getProUnitAmount } from "@/lib/billing"
import { NextResponse } from "next/server"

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

    const supabaseAdmin = getAdminClient()
    const { data: profile, error: profileErr } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single()

    if (profileErr || !profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 })
    }

    const userCurrency = (profile.currency || "EUR").toUpperCase()
    const stripeCustomerId = await ensureCustomer(stripe, supabaseAdmin, user, profile)
    await assertNotSubscribed(stripe, supabaseAdmin, stripeCustomerId, user.id)

    const origin = request.headers.get("origin") || "https://getveril.vercel.app"

    // Build Stripe Checkout Session (Managed Payments automatically handles Card, PayPal, Apple Pay, Google Pay)
    const session = await stripe.checkout.sessions.create({
      customer: stripeCustomerId,
      mode: "subscription",
      locale: "en",
      line_items: [
        {
          price_data: {
            currency: userCurrency.toLowerCase(),
            product_data: {
              name: "Veril PRO Membership",
              description: "Real-Time Push Sync, AI Neural Extraction & Predictive λ Cash Flow Forecasts",
              tax_code: "txcd_10103001",
            },
            unit_amount: getProUnitAmount(userCurrency),
            tax_behavior: "inclusive",
            recurring: {
              interval: "month",
            },
          },
          quantity: 1,
        },
      ],
      success_url: `${origin}/system?payment=success`,
      cancel_url: `${origin}/system?payment=cancelled`,
      metadata: {
        supabase_user_id: user.id,
      },
      subscription_data: {
        metadata: { supabase_user_id: user.id },
      },
    })

    return NextResponse.json({ url: session.url, sessionId: session.id })
  } catch (err: any) {
    if (err instanceof BillingError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    console.error("Stripe Checkout Route Error:", err)
    return NextResponse.json({ error: err.message || "Failed to create checkout session" }, { status: 500 })
  }
}
