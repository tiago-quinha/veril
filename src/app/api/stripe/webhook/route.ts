import { getAdminClient } from "@/lib/supabase-admin"
import { stripe } from "@/lib/stripe"
import { NextResponse } from "next/server"
import Stripe from "stripe"
import { grantOneOffPayment, syncSubscription, applyNewPaymentMethod, endAccessAfterRefund } from "@/lib/billing"

const getId = (ref: string | { id: string } | null | undefined) => (typeof ref === "string" ? ref : ref?.id)

export async function POST(request: Request) {
  const body = await request.text()
  const signature = request.headers.get("stripe-signature")

  let event: Stripe.Event

  try {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
    if (webhookSecret && signature) {
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret)
    } else if (process.env.NODE_ENV !== "production") {
      // Allow unverified events ONLY in non-production local development
      event = JSON.parse(body) as Stripe.Event
    } else {
      console.error("Missing STRIPE_WEBHOOK_SECRET or stripe-signature in production")
      return NextResponse.json({ error: "Missing webhook signature or secret" }, { status: 400 })
    }
  } catch (err: any) {
    console.error(`Webhook Signature Verification Failed: ${err.message}`)
    return NextResponse.json({ error: "Webhook signature verification failed" }, { status: 400 })
  }

  const supabaseAdmin = getAdminClient()

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session
        const subscriptionId = getId(session.subscription)
        if (subscriptionId) {
          await syncSubscription(stripe, supabaseAdmin, subscriptionId, session.metadata?.supabase_user_id)
        }
        break
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription
        await syncSubscription(stripe, supabaseAdmin, subscription.id)
        break
      }

      case "invoice.paid":
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice
        // The event uses the API version of the webhook endpoint, and older ones have the id at the top level.
        const subscriptionId = getId(
          invoice.parent?.subscription_details?.subscription ?? (invoice as any).subscription
        )
        if (subscriptionId) await syncSubscription(stripe, supabaseAdmin, subscriptionId)
        break
      }

      // Money given back: the access it paid for ends with it
      case "charge.refunded":
      case "charge.dispute.created": {
        const object = event.data.object as Stripe.Charge | Stripe.Dispute
        const charge = object.object === "charge" ? object : await stripe.charges.retrieve(getId(object.charge)!)
        if (object.object === "charge" && !object.refunded) break // part of it only
        await endAccessAfterRefund(stripe, supabaseAdmin, getId(charge.customer))
        break
      }

      case "setup_intent.succeeded": {
        await applyNewPaymentMethod(stripe, event.data.object as Stripe.SetupIntent)
        break
      }

      case "payment_intent.succeeded": {
        await grantOneOffPayment(supabaseAdmin, event.data.object as Stripe.PaymentIntent)
        break
      }

      default:
        console.log(`Unhandled Stripe Webhook Event: ${event.type}`)
    }

    return NextResponse.json({ received: true })
  } catch (err: any) {
    console.error("Stripe Webhook Handler Error:", err)
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 })
  }
}
