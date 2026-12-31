import { getAdminClient } from "@/lib/supabase-admin"
import { createClient as createServerClient } from "@/lib/supabase-server"
import { NextResponse } from "next/server"
import { buildSubscriptionUpdatedJournal } from "@/lib/journal-utils"
import { stripe, isStripeConfigured } from "@/lib/stripe"
import { hasActivePro } from "@/lib/pro-access"
import {
  BillingError,
  cancelSubscription,
  claimRetentionDiscount,
  DATA_RETENTION_DAYS,
  FREE_QUOTA,
  PRO_QUOTA,
  resumeSubscription,
  syncUser,
  updateProfile,
} from "@/lib/billing"

export async function POST(request: Request) {
  try {
    const supabaseServer = await createServerClient()
    const { data: { user } } = await supabaseServer.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { action, reason, feedback } = await request.json()

    const supabaseAdmin = getAdminClient()
    const { data: profile, error: profileErr } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single()

    if (profileErr || !profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 })
    }

    if (action === "upgrade") {
      // Local development only: grants PRO without a payment
      if (process.env.NODE_ENV === "production") {
        return NextResponse.json(
          { error: "Direct upgrades are disabled. Please subscribe via the secure Stripe payment checkout." },
          { status: 403 }
        )
      }

      await updateProfile(supabaseAdmin, user.id, {
        subscription_tier: "PRO",
        ai_quota_limit: PRO_QUOTA,
        ai_quota_usage: 0,
        pro_expires_at: null,
      })

      return NextResponse.json({ success: true, message: "Welcome to Veril PRO!" })
    } else if (action === "sync") {
      // Called right after a payment so PRO appears without waiting for the webhook
      if (isStripeConfigured()) await syncUser(stripe, supabaseAdmin, profile)
      return NextResponse.json({ success: true })
    } else if (action === "claim_discount") {
      await claimRetentionDiscount(stripe, supabaseAdmin, profile)
      return NextResponse.json({ success: true, message: "50% off applied to your next 3 renewals." })
    } else if (action === "resume") {
      await resumeSubscription(stripe, supabaseAdmin, profile)
      return NextResponse.json({ success: true, message: "Your PRO subscription will keep renewing." })
    } else if (action === "cancel") {
      if (!profile.stripe_subscription_id && !hasActivePro(profile)) {
        return NextResponse.json({ error: "There is no PRO subscription to cancel." }, { status: 409 })
      }

      const churnSurvey = {
        churn_survey: {
          reason: reason || "unspecified",
          feedback: feedback || "",
          cancelled_at: new Date().toISOString(),
        },
      }

      if (profile.stripe_subscription_id) {
        // Stripe first: if it fails, the user must not be told that billing stopped
        const { accessUntil } = await cancelSubscription(stripe, supabaseAdmin, profile)
        const { data: latest } = await supabaseAdmin.from("profiles").select("ai_journal").eq("id", user.id).single()
        await updateProfile(supabaseAdmin, user.id, {
          ai_journal: buildSubscriptionUpdatedJournal(latest?.ai_journal, churnSurvey),
        })
        return NextResponse.json({ success: true, accessUntil })
      }

      // PRO without a Stripe subscription (one-off payment or manual grant) has nothing to run down
      const dataRetentionDeadline = new Date()
      dataRetentionDeadline.setDate(dataRetentionDeadline.getDate() + DATA_RETENTION_DAYS)

      await updateProfile(supabaseAdmin, user.id, {
        subscription_tier: "FREE",
        ai_quota_limit: FREE_QUOTA,
        ai_journal: buildSubscriptionUpdatedJournal(profile.ai_journal, {
          ...churnSurvey,
          pro_data_retention_deadline: dataRetentionDeadline.toISOString(),
        }),
      })

      return NextResponse.json({ success: true, accessUntil: null })
    } else {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 })
    }
  } catch (err: any) {
    if (err instanceof BillingError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    console.error("Subscription API Route Error:", err)
    return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 })
  }
}
