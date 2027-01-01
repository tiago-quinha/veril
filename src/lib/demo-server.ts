import { DEMO_LIFETIME_MS, isDemoUser } from "./demo"
import { buildDemoData, DEMO_CATEGORIES, demoUsername } from "./demo-seed"

// Server only. `admin` is the service-role Supabase client.

const MAX_LIVE_DEMOS = 1500
const MAX_DEMOS_PER_HOUR = 500

// These reference auth.users without ON DELETE CASCADE, so they go first. Order matters.
const USER_TABLES = ["wallet_routes", "wallets", "merchant_rules", "budgets", "tracker_expense", "account_balance", "income", "categories"]

function check<T extends { error: { message: string } | null }>(result: T): T {
  if (result.error) throw new Error(result.error.message)
  return result
}

/** Deletes a user and every row they own. */
export async function purgeUser(admin: any, userId: string): Promise<void> {
  for (const table of USER_TABLES) {
    check(await admin.from(table).delete().eq("user_id", userId))
  }
  check(await admin.auth.admin.deleteUser(userId))
}

async function listDemoUsers(admin: any): Promise<{ id: string; created_at: string }[]> {
  const demos = []
  for (let page = 1; ; page++) {
    const { data } = check(await admin.auth.admin.listUsers({ page, perPage: 1000 })) as any
    demos.push(...data.users.filter(isDemoUser))
    if (data.users.length < 1000) return demos
  }
}

/** Whether there is room for another demo, and the cleanup to run once the visitor has been answered. */
export async function checkDemoRoom(admin: any, now = Date.now()): Promise<{ hasRoom: boolean; cleanUp: () => Promise<void> }> {
  const demos = await listDemoUsers(admin)
  const age = (user: { created_at: string }) => now - new Date(user.created_at).getTime()
  const expired = demos.filter((user) => age(user) > DEMO_LIFETIME_MS)

  const live = demos.filter((user) => age(user) <= DEMO_LIFETIME_MS)
  return {
    hasRoom: live.length < MAX_LIVE_DEMOS && live.filter((user) => age(user) < 3_600_000).length < MAX_DEMOS_PER_HOUR,
    // A few per visit; the next visitor continues
    cleanUp: async () => {
      for (const user of expired.slice(0, 10)) {
        await purgeUser(admin, user.id).catch((err) => console.error("[Demo] cleanup failed:", user.id, err))
      }
    },
  }
}

export async function createDemoAccount(admin: any): Promise<{ email: string; password: string }> {
  // .invalid is a reserved domain: nothing can ever be delivered to it.
  const email = `demo-${crypto.randomUUID()}@demo.veril.invalid`
  const password = `${crypto.randomUUID()}${crypto.randomUUID()}`.slice(0, 64)

  const { data } = check(await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { demo: true },
    user_metadata: { full_name: "Alex Costa", username: demoUsername(email.slice(5)) },
  })) as any
  const userId: string = data.user.id

  try {
    const categories = check(await admin.from("categories")
      .insert(DEMO_CATEGORIES.map((c) => ({ ...c, user_id: userId })))
      .select("id, name")) as any
    const ids = Object.fromEntries(categories.data.map((c: { id: number; name: string }) => [c.name, c.id]))
    const seed = buildDemoData(userId, ids)

    for (const result of await Promise.all([
      admin.from("merchant_rules").insert(seed.rules),
      admin.from("tracker_expense").insert(seed.expenses),
      admin.from("account_balance").insert(seed.balances),
      admin.from("budgets").insert(seed.budgets),
      admin.from("portfolio_assets").insert(seed.assets),
      admin.from("portfolio_snapshots").insert(seed.snapshots),
      admin.from("profiles").upsert({ ...seed.profile, pro_expires_at: new Date(Date.now() + DEMO_LIFETIME_MS).toISOString() }),
    ])) check(result)
  } catch (err) {
    await purgeUser(admin, userId).catch(() => {})
    throw err
  }

  return { email, password }
}
