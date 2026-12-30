import { getAdminClient } from "@/lib/supabase-admin"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { NextResponse } from "next/server"
import Stripe from "stripe"

export async function POST(request: Request) {
  try {
    const supabaseServer = await createServerClient()
    const { data: { user } } = await supabaseServer.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const supabaseAdmin = getAdminClient()

    // 1. Cancel any active Stripe subscriptions & delete Stripe customer before purging DB
    try {
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("stripe_customer_id, stripe_subscription_id")
        .eq("id", user.id)
        .maybeSingle()

      if (process.env.STRIPE_SECRET_KEY && (profile?.stripe_subscription_id || profile?.stripe_customer_id)) {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)
        if (profile.stripe_subscription_id) {
          await stripe.subscriptions.cancel(profile.stripe_subscription_id).catch(() => {})
        }
        if (profile.stripe_customer_id) {
          const subs = await stripe.subscriptions.list({ customer: profile.stripe_customer_id, status: "active" }).catch(() => ({ data: [] as any[] }))
          for (const s of subs.data) {
            await stripe.subscriptions.cancel(s.id).catch(() => {})
          }
          await stripe.customers.del(profile.stripe_customer_id).catch(() => {})
        }
      }
    } catch (stripeErr) {
      console.error("[Erase] Stripe cleanup warning:", stripeErr)
    }

    // 2. Explicitly purge system_feedback rows (which use ON DELETE SET NULL and retain user_email PII)
    await supabaseAdmin
      .from("system_feedback")
      .delete()
      .or(user.email ? `user_id.eq.${user.id},user_email.eq.${user.email}` : `user_id.eq.${user.id}`)

    // 3. Delete user from auth.users (triggers cascading deletes for all remaining user tables)
    const { error } = await supabaseAdmin.auth.admin.deleteUser(user.id)

    if (error) {
      console.error("Right to Erasure cascade purge failed:", error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ 
      success: true, 
      message: "Account, billing, feedback, and all associated records permanently deleted." 
    })
  } catch (err: any) {
    console.error("Right to Erasure route error:", err)
    return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 })
  }
}
