import { getAdminClient } from "@/lib/supabase-admin"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { NextResponse } from "next/server"
import Stripe from "stripe"
import { purgeUser } from "@/lib/demo-server"

export async function POST(request: Request) {
  try {
    const supabaseServer = await createServerClient()
    const { data: { user } } = await supabaseServer.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const supabaseAdmin = getAdminClient()

    const ignoreMissing = (error: any) => {
      if (error?.code !== "resource_missing") throw error
    }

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
          await stripe.subscriptions.cancel(profile.stripe_subscription_id).catch(ignoreMissing)
        }
        if (profile.stripe_customer_id) {
          const subs = await stripe.subscriptions.list({ customer: profile.stripe_customer_id, status: "all" }).catch((e) => { ignoreMissing(e); return { data: [] as any[] } })
          for (const s of subs.data) {
            if (s.status === "canceled" || s.status === "incomplete_expired") continue
            await stripe.subscriptions.cancel(s.id).catch(ignoreMissing)
          }
          await stripe.customers.del(profile.stripe_customer_id).catch(() => {})
        }
      }
    } catch (stripeErr) {
      // Deleting now would leave a card being charged for an account nobody can find
      console.error("[Erase] could not cancel the subscription:", stripeErr)
      return NextResponse.json(
        { error: "We could not cancel your subscription, so nothing was deleted. Try again in a few minutes." },
        { status: 502 }
      )
    }

    // 2. Explicitly purge system_feedback rows (which use ON DELETE SET NULL and retain user_email PII)
    await supabaseAdmin
      .from("system_feedback")
      .delete()
      .or(user.email ? `user_id.eq.${user.id},user_email.eq.${user.email}` : `user_id.eq.${user.id}`)

    // 3. Delete owned rows (several tables have no cascade), then the auth user
    await purgeUser(supabaseAdmin, user.id)

    return NextResponse.json({ 
      success: true, 
      message: "Account, billing, feedback, and all associated records permanently deleted." 
    })
  } catch (err: any) {
    console.error("Right to Erasure route error:", err)
    return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 })
  }
}
