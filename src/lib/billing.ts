// Server-side PRO billing. Stripe is the source of truth: every change re-reads the
// subscription from Stripe and copies the result to `profiles`, so repeated or
// out-of-order webhooks converge on the same state.
//
// Clients are passed in so tests can replace them.

import type Stripe from "stripe"
import { getProPrice } from "./format"
import { buildSubscriptionUpdatedJournal } from "./journal-utils"

// ASSUMPTION: days PRO keeps working after a renewal is due, to cover webhook delay and card retries.
export const RENEWAL_GRACE_DAYS = 3
// ASSUMPTION: a one-off payment started before this release buys this many days of PRO.
export const ONE_OFF_ACCESS_DAYS = 31
export const DATA_RETENTION_DAYS = 90

export const PRO_QUOTA = 300
export const FREE_QUOTA = 50

// The cancel screen promises 50% off for the next 3 billing cycles.
const RETENTION_COUPON_ID = "veril_retention_50_3m"
const PRO_PRODUCT_ID = "veril_pro"

const DAY_MS = 24 * 60 * 60 * 1000
const ZERO_DECIMAL_CURRENCIES = new Set(["JPY"])

/** An error whose message is safe to show to the user. */
export class BillingError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** The advertised monthly price in Stripe's smallest currency unit (yen has no cents). */
export function getProUnitAmount(currency: string): number {
  const code = currency.toUpperCase()
  const amount = parseFloat(getProPrice(code).amount)
  return Math.round(ZERO_DECIMAL_CURRENCIES.has(code) ? amount : amount * 100)
}

const iso = (ms: number) => new Date(ms).toISOString()

type SubscriptionPhase = "pending" | "current" | "unpaid" | "ended"

function getPhase(status: Stripe.Subscription.Status): SubscriptionPhase {
  switch (status) {
    case "active":
    case "trialing":
      return "current"
    case "incomplete":
      return "pending"
    case "canceled":
    case "incomplete_expired":
      return "ended"
    default: // past_due, unpaid, paused
      return "unpaid"
  }
}

/** Works out what the profile should say, given what Stripe says. Returns null when nothing should change. */
export function getProfileUpdate(sub: Stripe.Subscription, profile: any, now: Date = new Date()): Record<string, any> | null {
  const phase = getPhase(sub.status)
  const isStoredSubscription = profile.stripe_subscription_id === sub.id

  // Not paid for yet: never touches current access.
  if (phase === "pending") return null

  if (phase === "ended") {
    // An abandoned or older subscription ending must not remove access that came from elsewhere.
    if (!isStoredSubscription) return null
    return {
      subscription_tier: "FREE",
      ai_quota_limit: FREE_QUOTA,
      stripe_subscription_id: null,
      subscription_status: sub.status,
      subscription_period_end: null,
      subscription_cancel_at_period_end: false,
      pro_expires_at: null,
      ai_journal: buildSubscriptionUpdatedJournal(profile.ai_journal, {
        pro_data_retention_deadline: iso(now.getTime() + DATA_RETENTION_DAYS * DAY_MS),
      }),
    }
  }

  const item = sub.items.data[0]
  if (!item) throw new Error(`Subscription ${sub.id} has no items`)

  const storedPaidThrough =
    isStoredSubscription && profile.subscription_period_end ? new Date(profile.subscription_period_end).getTime() : null

  let paidThrough: number
  if (phase === "current") {
    paidThrough = item.current_period_end * 1000
  } else {
    // The current period is unpaid, so access ran out when it began. Stripe keeps opening new
    // periods while a payment is overdue, and those must not push the date forward.
    paidThrough = item.current_period_start * 1000
    if (storedPaidThrough !== null) paidThrough = Math.min(paidThrough, storedPaidThrough)
  }

  // The Stripe portal may set cancel_at instead of cancel_at_period_end.
  const willEnd = sub.cancel_at_period_end || Boolean(sub.cancel_at)
  let expiresAt = paidThrough + RENEWAL_GRACE_DAYS * DAY_MS
  if (willEnd && phase === "current") {
    expiresAt = sub.cancel_at ? Math.min(paidThrough, sub.cancel_at * 1000) : paidThrough
  }

  const update: Record<string, any> = {
    subscription_tier: "PRO",
    ai_quota_limit: PRO_QUOTA,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    stripe_subscription_id: sub.id,
    subscription_status: sub.status,
    subscription_period_end: iso(paidThrough),
    subscription_cancel_at_period_end: willEnd,
    pro_expires_at: iso(expiresAt),
  }

  // The AI allowance is monthly, so a new paid period starts it again.
  if (phase === "current" && (storedPaidThrough === null || paidThrough > storedPaidThrough)) {
    update.ai_quota_usage = 0
  }
  return update
}

async function findProfile(db: any, column: "id" | "stripe_customer_id", value: string): Promise<any | null> {
  const { data, error } = await db.from("profiles").select("*").eq(column, value).maybeSingle()
  if (error) throw error
  return data
}

export async function updateProfile(db: any, userId: string, update: Record<string, any>): Promise<void> {
  const { error } = await db.from("profiles").update(update).eq("id", userId)
  // Must throw: a failed write makes the webhook return 500, and Stripe then retries it.
  if (error) throw error
}

/** Copies the current state of a Stripe subscription to the profile that owns it. */
export async function syncSubscription(stripe: Stripe, db: any, subscriptionId: string, userId?: string | null): Promise<void> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId)
  const ownerId = userId || sub.metadata?.supabase_user_id
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id

  const profile =
    (ownerId && (await findProfile(db, "id", ownerId))) || (await findProfile(db, "stripe_customer_id", customerId))
  if (!profile) {
    console.warn(`[Billing] No profile for subscription ${sub.id}`)
    return
  }

  const update = getProfileUpdate(sub, profile)
  if (update) await updateProfile(db, profile.id, update)
}

/** Refreshes one account from Stripe, for use right after a payment, before the webhook lands. */
export async function syncUser(stripe: Stripe, db: any, profile: any): Promise<void> {
  if (!profile.stripe_customer_id) return
  const live = await findLiveSubscription(stripe, profile.stripe_customer_id)
  const id = live?.id || profile.stripe_subscription_id
  if (id) await syncSubscription(stripe, db, id, profile.id)
}

async function findLiveSubscription(stripe: Stripe, customerId: string): Promise<Stripe.Subscription | undefined> {
  // Without a status filter Stripe returns every subscription that is not canceled.
  const { data } = await stripe.subscriptions.list({ customer: customerId, limit: 100 })
  return data.find((s) => ["current", "unpaid"].includes(getPhase(s.status)))
}

/** Refuses to start a second subscription, which would bill the customer twice. */
export async function assertNotSubscribed(stripe: Stripe, db: any, customerId: string, userId: string): Promise<void> {
  const live = await findLiveSubscription(stripe, customerId)
  if (!live) return
  await syncSubscription(stripe, db, live.id, userId)
  throw new BillingError(
    getPhase(live.status) === "current"
      ? "You already have an active PRO subscription."
      : "Your last PRO payment failed. Update your payment method under Manage Billing.",
    409
  )
}

export async function ensureCustomer(
  stripe: Stripe,
  db: any,
  user: { id: string; email?: string },
  profile: any
): Promise<string> {
  if (profile.stripe_customer_id) return profile.stripe_customer_id
  const customer = await stripe.customers.create(
    { email: user.email, metadata: { supabase_user_id: user.id } },
    { idempotencyKey: `customer-${user.id}` }
  )
  await updateProfile(db, user.id, { stripe_customer_id: customer.id })
  return customer.id
}

/** Fetches an object with a fixed id, creating it the first time it is needed. */
async function getOrCreate<T>(retrieve: () => Promise<T>, create: () => Promise<T>): Promise<T> {
  try {
    return await retrieve()
  } catch (err: any) {
    if (err?.code !== "resource_missing") throw err
  }
  try {
    return await create()
  } catch (err: any) {
    if (err?.code === "resource_already_exists") return retrieve()
    throw err
  }
}

/**
 * Starts a monthly subscription that stays "incomplete" until its first invoice is paid
 * with the returned client secret. No access is granted here.
 */
export async function startSubscription(
  stripe: Stripe,
  db: any,
  user: { id: string; email?: string },
  profile: any
): Promise<{ clientSecret: string; amount: number; currency: string }> {
  const currency = (profile.currency || "EUR").toLowerCase()
  const amount = getProUnitAmount(currency)
  const customer = await ensureCustomer(stripe, db, user, profile)
  await assertNotSubscribed(stripe, db, customer, user.id)

  // Reopening the payment window continues the unpaid attempt. One at an outdated price is dropped.
  const pending = await stripe.subscriptions.list({
    customer,
    status: "incomplete",
    limit: 100,
    expand: ["data.latest_invoice.confirmation_secret"],
  })
  for (const sub of pending.data) {
    const price = sub.items.data[0]?.price
    const secret = getClientSecret(sub)
    if (secret && price?.unit_amount === amount && price.currency === currency) {
      return { clientSecret: secret, amount, currency }
    }
    await stripe.subscriptions.cancel(sub.id)
  }

  const product = await getOrCreate(
    () => stripe.products.retrieve(PRO_PRODUCT_ID),
    () =>
      stripe.products.create({
        id: PRO_PRODUCT_ID,
        name: "Veril PRO Membership",
        description: "Real-Time Push Sync, AI Neural Extraction & Predictive λ Cash Flow Forecasts",
        tax_code: "txcd_10103001",
      })
  )

  const sub = await stripe.subscriptions.create({
    customer,
    items: [
      {
        price_data: {
          currency,
          product: product.id,
          unit_amount: amount,
          tax_behavior: "inclusive",
          recurring: { interval: "month" },
        },
      },
    ],
    payment_behavior: "default_incomplete",
    payment_settings: { save_default_payment_method: "on_subscription" },
    metadata: { supabase_user_id: user.id },
    expand: ["latest_invoice.confirmation_secret"],
  })

  const clientSecret = getClientSecret(sub)
  if (!clientSecret) throw new Error(`Subscription ${sub.id} has no payment to confirm`)
  return { clientSecret, amount, currency }
}

function getClientSecret(sub: Stripe.Subscription): string | null {
  const invoice = sub.latest_invoice
  return (invoice && typeof invoice !== "string" && invoice.confirmation_secret?.client_secret) || null
}

/** Applies the one-time 50% offer to the renewals of an existing subscription. Charges nothing now. */
export async function claimRetentionDiscount(stripe: Stripe, db: any, profile: any): Promise<void> {
  if (!profile.stripe_subscription_id || !profile.stripe_customer_id) {
    throw new BillingError("This offer is only for active PRO subscriptions.", 409)
  }
  const [sub, customer] = await Promise.all([
    stripe.subscriptions.retrieve(profile.stripe_subscription_id),
    stripe.customers.retrieve(profile.stripe_customer_id),
  ])
  if (sub.status !== "active") {
    throw new BillingError("This offer is only for active PRO subscriptions.", 409)
  }
  // The app can write ai_journal from the browser, so Stripe's copy of the flag is the one that counts.
  const claimedInStripe = !customer.deleted && customer.metadata?.retention_discount_claimed_at
  if (claimedInStripe || profile.ai_journal?.retention_discount_claimed_at) {
    throw new BillingError("This exclusive offer has already been redeemed on your account.", 409)
  }

  const coupon = await getOrCreate(
    () => stripe.coupons.retrieve(RETENTION_COUPON_ID),
    () =>
      stripe.coupons.create({
        id: RETENTION_COUPON_ID,
        name: "Veril PRO 50% off for 3 months",
        percent_off: 50,
        duration: "repeating",
        duration_in_months: 3,
      })
  )

  const claimedAt = new Date().toISOString()
  // Flag first: if the next call fails the user can contact support, but nobody can claim twice.
  await stripe.customers.update(profile.stripe_customer_id, { metadata: { retention_discount_claimed_at: claimedAt } })
  try {
    await stripe.subscriptions.update(sub.id, { discounts: [{ coupon: coupon.id }], cancel_at_period_end: false })
  } catch (err) {
    await stripe.customers.update(profile.stripe_customer_id, { metadata: { retention_discount_claimed_at: "" } })
    throw err
  }
  await updateProfile(db, profile.id, {
    ai_journal: buildSubscriptionUpdatedJournal(profile.ai_journal, { retention_discount_claimed_at: claimedAt }),
  })
  await syncSubscription(stripe, db, sub.id, profile.id)
}

/**
 * Stops future charges. A paid-up subscription keeps PRO until the period ends, as the terms promise.
 * An overdue one ends now, because waiting would let Stripe keep retrying the card.
 */
export async function cancelSubscription(stripe: Stripe, db: any, profile: any): Promise<{ accessUntil: string | null }> {
  const sub = await stripe.subscriptions.retrieve(profile.stripe_subscription_id)
  const phase = getPhase(sub.status)
  if (phase === "current") {
    await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true })
  } else if (phase !== "ended") {
    await stripe.subscriptions.cancel(sub.id)
  }
  await syncSubscription(stripe, db, sub.id, profile.id)
  return { accessUntil: phase === "current" ? iso(sub.items.data[0].current_period_end * 1000) : null }
}

/** Undoes a scheduled cancellation while the paid period is still running. */
export async function resumeSubscription(stripe: Stripe, db: any, profile: any): Promise<void> {
  if (!profile.stripe_subscription_id) throw new BillingError("There is no subscription to resume.", 409)
  const sub = await stripe.subscriptions.retrieve(profile.stripe_subscription_id)
  if (getPhase(sub.status) !== "current") throw new BillingError("This subscription has already ended.", 409)
  // Stripe rejects sending both; a date set in the portal is cleared through cancel_at.
  await stripe.subscriptions.update(
    sub.id,
    sub.cancel_at_period_end ? { cancel_at_period_end: false } : { cancel_at: "" }
  )
  await syncSubscription(stripe, db, sub.id, profile.id)
}

/** Makes a newly saved payment method the one that renewals use. */
export async function applyNewPaymentMethod(stripe: Stripe, setupIntent: Stripe.SetupIntent): Promise<void> {
  const id = (ref: string | { id: string } | null) => (typeof ref === "string" ? ref : ref?.id)
  const customer = id(setupIntent.customer)
  const paymentMethod = id(setupIntent.payment_method)
  if (!customer || !paymentMethod) return

  await stripe.customers.update(customer, { invoice_settings: { default_payment_method: paymentMethod } })
  const live = await findLiveSubscription(stripe, customer)
  // The subscription's own default wins over the customer's, so it has to change too.
  if (live) await stripe.subscriptions.update(live.id, { default_payment_method: paymentMethod })
}

/** A one-off payment opened before recurring billing shipped. Gives a fixed amount of time, never open-ended PRO. */
export async function grantOneOffPayment(db: any, paymentIntent: Stripe.PaymentIntent): Promise<void> {
  // Subscription payments don't carry this metadata, so they never reach the grant below.
  const userId = paymentIntent.metadata?.supabase_user_id
  if (!userId) return
  const profile = await findProfile(db, "id", userId)
  if (!profile || profile.stripe_subscription_id) return
  // Already PRO without an expiry: adding one would take something away.
  if ((profile.subscription_tier || "").toUpperCase() === "PRO" && !profile.pro_expires_at) return

  await updateProfile(db, userId, {
    subscription_tier: "PRO",
    ai_quota_limit: PRO_QUOTA,
    ai_quota_usage: 0,
    pro_expires_at: iso(paymentIntent.created * 1000 + ONE_OFF_ACCESS_DAYS * DAY_MS),
  })
}

/** A full refund or a dispute ends the subscription now, not at the end of a period nobody paid for. */
export async function endAccessAfterRefund(stripe: Stripe, db: any, customerId: string | undefined): Promise<void> {
  if (!customerId) return
  const { data: subscriptions } = await stripe.subscriptions.list({ customer: customerId, status: "all" })
  for (const sub of subscriptions) {
    if (["canceled", "incomplete_expired"].includes(sub.status)) continue
    await stripe.subscriptions.cancel(sub.id)
    await syncSubscription(stripe, db, sub.id)
  }
}
