import assert from "node:assert/strict"
import { test } from "node:test"
import {
  assertNotSubscribed,
  cancelSubscription,
  claimRetentionDiscount,
  getProfileUpdate,
  getProUnitAmount,
  grantOneOffPayment,
  RENEWAL_GRACE_DAYS,
  startSubscription,
  syncSubscription,
  applyNewPaymentMethod,
} from "../src/lib/billing.ts"
import { hasActivePro } from "../src/lib/pro-access.ts"

const DAY = 24 * 60 * 60 * 1000
const JAN = Date.UTC(2027, 0, 1)
const FEB = Date.UTC(2027, 1, 1)
const MAR = Date.UTC(2027, 2, 1)
const at = (ms: number) => new Date(ms)

function makeSub(overrides: any = {}): any {
  const { start = JAN, end = FEB, ...rest } = overrides
  return {
    id: "sub_1",
    status: "active",
    customer: "cus_1",
    metadata: { supabase_user_id: "user_1" },
    cancel_at_period_end: false,
    cancel_at: null,
    items: {
      data: [
        {
          current_period_start: start / 1000,
          current_period_end: end / 1000,
          price: { unit_amount: 499, currency: "eur" },
        },
      ],
    },
    latest_invoice: { confirmation_secret: { client_secret: "secret_1" } },
    ...rest,
  }
}

const free = (extra: any = {}) => ({ id: "user_1", subscription_tier: "FREE", currency: "EUR", ...extra })

/** In-memory stand-in for the few Supabase calls billing makes. */
function makeDb(profile: any) {
  return {
    profile,
    from: () => ({
      select: () => ({
        eq: (column: string, value: string) => ({
          maybeSingle: async () => ({ data: profile[column] === value ? { ...profile } : null, error: null }),
        }),
      }),
      update: (values: any) => ({
        eq: async () => {
          Object.assign(profile, values)
          return { error: null }
        },
      }),
    }),
  }
}

/** In-memory Stripe holding one customer. Records writes in `calls`. */
function makeStripe(subs: any[]) {
  const calls: [string, any][] = []
  const customer: any = { id: "cus_1", metadata: {} }
  const find = (id: string) => subs.find((s) => s.id === id)
  const missing = async () => {
    throw Object.assign(new Error("missing"), { code: "resource_missing" })
  }
  const stripe: any = {
    subscriptions: {
      retrieve: async (id: string) => find(id),
      list: async ({ status }: any) => ({
        data: subs.filter((s) => (status ? s.status === status : s.status !== "canceled")),
      }),
      create: async (params: any) => {
        calls.push(["subscriptions.create", params])
        const sub = makeSub({ id: "sub_new", status: "incomplete" })
        subs.push(sub)
        return sub
      },
      update: async (id: string, params: any) => {
        calls.push(["subscriptions.update", params])
        return Object.assign(find(id), params)
      },
      cancel: async (id: string) => {
        calls.push(["subscriptions.cancel", id])
        return Object.assign(find(id), { status: "canceled" })
      },
    },
    customers: {
      create: async () => customer,
      retrieve: async () => customer,
      update: async (_id: string, params: any) => Object.assign(customer, params),
    },
    products: { retrieve: missing, create: async (p: any) => p },
    coupons: { retrieve: missing, create: async (p: any) => p },
  }
  return { stripe, calls, customer }
}

test("prices are charged as advertised, including yen, which has no cents", () => {
  assert.equal(getProUnitAmount("EUR"), 499)
  assert.equal(getProUnitAmount("brl"), 2950)
  assert.equal(getProUnitAmount("JPY"), 800)
})

test("PRO without an expiry date lasts, PRO with a past one does not", () => {
  assert.equal(hasActivePro({ subscription_tier: "PRO" }), true)
  assert.equal(hasActivePro({ subscription_tier: "pro", pro_expires_at: null }), true)
  assert.equal(hasActivePro({ subscription_tier: "PRO", pro_expires_at: at(FEB).toISOString() }, at(FEB - 1)), true)
  assert.equal(hasActivePro({ subscription_tier: "PRO", pro_expires_at: at(FEB).toISOString() }, at(FEB)), false)
  assert.equal(hasActivePro({ subscription_tier: "FREE", pro_expires_at: at(FEB).toISOString() }, at(JAN)), false)
  assert.equal(hasActivePro(null), false)
})

test("an unpaid first invoice grants nothing, payment grants PRO, renewal extends it and resets AI usage", async () => {
  const sub = makeSub({ status: "incomplete" })
  const { stripe } = makeStripe([sub])
  const db = makeDb(free({ ai_quota_usage: 40 }))

  await syncSubscription(stripe, db, "sub_1")
  assert.equal(db.profile.subscription_tier, "FREE")

  sub.status = "active"
  await syncSubscription(stripe, db, "sub_1")
  assert.equal(db.profile.subscription_tier, "PRO")
  assert.equal(db.profile.pro_expires_at, at(FEB + RENEWAL_GRACE_DAYS * DAY).toISOString())
  assert.equal(db.profile.ai_quota_usage, 0)

  // The same event again must not hand out a fresh allowance.
  db.profile.ai_quota_usage = 25
  await syncSubscription(stripe, db, "sub_1")
  assert.equal(db.profile.ai_quota_usage, 25)

  Object.assign(sub.items.data[0], { current_period_start: FEB / 1000, current_period_end: MAR / 1000 })
  await syncSubscription(stripe, db, "sub_1")
  assert.equal(db.profile.pro_expires_at, at(MAR + RENEWAL_GRACE_DAYS * DAY).toISOString())
  assert.equal(db.profile.ai_quota_usage, 0)
})

test("a failed renewal expires after the grace period, and stays expired as unpaid periods pile up", () => {
  const profile = free({ stripe_subscription_id: "sub_1", subscription_period_end: at(MAR).toISOString() })
  const graceEnd = at(FEB + RENEWAL_GRACE_DAYS * DAY).toISOString()

  const first = getProfileUpdate(makeSub({ status: "past_due", start: FEB, end: MAR }), profile)!
  assert.equal(first.pro_expires_at, graceEnd)

  const later = makeSub({ status: "past_due", start: MAR, end: MAR + 31 * DAY })
  assert.equal(getProfileUpdate(later, { ...profile, ...first })!.pro_expires_at, graceEnd)
})

test("cancelling keeps PRO to the end of the paid period, then drops to FREE", async () => {
  const sub = makeSub()
  const { stripe, calls } = makeStripe([sub])
  const db = makeDb(free({ subscription_tier: "PRO", stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1" }))

  const { accessUntil } = await cancelSubscription(stripe, db, db.profile)
  assert.deepEqual(calls, [["subscriptions.update", { cancel_at_period_end: true }]])
  assert.equal(accessUntil, at(FEB).toISOString())
  assert.equal(db.profile.subscription_tier, "PRO")
  assert.equal(db.profile.pro_expires_at, at(FEB).toISOString())

  sub.status = "canceled"
  await syncSubscription(stripe, db, "sub_1")
  assert.equal(db.profile.subscription_tier, "FREE")
  assert.equal(db.profile.stripe_subscription_id, null)
})

test("cancelling an overdue subscription ends it now, so the card is not retried", async () => {
  const { stripe, calls } = makeStripe([makeSub({ status: "past_due" })])
  const db = makeDb(free({ subscription_tier: "PRO", stripe_subscription_id: "sub_1" }))
  const { accessUntil } = await cancelSubscription(stripe, db, db.profile)
  assert.deepEqual(calls, [["subscriptions.cancel", "sub_1"]])
  assert.equal(accessUntil, null)
  assert.equal(db.profile.subscription_tier, "FREE")
})

test("an abandoned checkout expiring does not remove PRO that came from elsewhere", () => {
  const profile = free({ subscription_tier: "PRO", stripe_subscription_id: null })
  assert.equal(getProfileUpdate(makeSub({ status: "incomplete_expired" }), profile), null)
})

test("reopening the payment window reuses the unpaid subscription", async () => {
  const { stripe, calls } = makeStripe([])
  const db = makeDb(free())
  await startSubscription(stripe, db, { id: "user_1" }, db.profile)
  const again = await startSubscription(stripe, db, { id: "user_1" }, db.profile)
  assert.deepEqual(again, { clientSecret: "secret_1", amount: 499, currency: "eur" })
  assert.equal(calls.length, 1)
  const params = calls[0][1]
  assert.equal(params.items[0].price_data.unit_amount, 499)
  assert.deepEqual(params.items[0].price_data.recurring, { interval: "month" })
  assert.equal(params.payment_behavior, "default_incomplete")
})

test("a second subscription is refused", async () => {
  const { stripe } = makeStripe([makeSub()])
  const db = makeDb(free({ stripe_customer_id: "cus_1" }))
  await assert.rejects(assertNotSubscribed(stripe, db, "cus_1", "user_1"), /already have an active/)
  // The refusal also repairs a profile that had missed the webhook.
  assert.equal(db.profile.subscription_tier, "PRO")
})

test("the 50% offer is refused for a FREE account and makes no charge", async () => {
  const { stripe, calls } = makeStripe([])
  const db = makeDb(free())
  await assert.rejects(claimRetentionDiscount(stripe, db, db.profile), /only for active PRO/)
  assert.deepEqual(calls, [])
})

test("the 50% offer discounts renewals once, even if the browser clears its own flag", async () => {
  const { stripe, calls } = makeStripe([makeSub()])
  const db = makeDb(free({ subscription_tier: "PRO", stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1" }))
  await claimRetentionDiscount(stripe, db, db.profile)
  assert.deepEqual(calls, [
    ["subscriptions.update", { discounts: [{ coupon: "veril_retention_50_3m" }], cancel_at_period_end: false }],
  ])
  assert.ok(db.profile.ai_journal.retention_discount_claimed_at)

  db.profile.ai_journal = {}
  await assert.rejects(claimRetentionDiscount(stripe, db, db.profile), /already been redeemed/)
})

test("a new card becomes the one renewals use", async () => {
  const { stripe, calls, customer } = makeStripe([makeSub({ status: "past_due" })])
  await applyNewPaymentMethod(stripe, { customer: "cus_1", payment_method: "pm_2" } as any)
  assert.equal(customer.invoice_settings.default_payment_method, "pm_2")
  assert.deepEqual(calls, [["subscriptions.update", { default_payment_method: "pm_2" }]])
})

test("an old one-off payment gives a fixed time, and never shortens open-ended PRO", async () => {
  const payment: any = { created: JAN / 1000, metadata: { supabase_user_id: "user_1" } }
  const db = makeDb(free())
  await grantOneOffPayment(db, payment)
  assert.equal(db.profile.pro_expires_at, at(JAN + 31 * DAY).toISOString())

  const existing = makeDb(free({ subscription_tier: "PRO", pro_expires_at: null }))
  await grantOneOffPayment(existing, payment)
  assert.equal(existing.profile.pro_expires_at, null)
})
