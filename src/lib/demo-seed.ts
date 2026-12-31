// Sample data for demo accounts, relative to today so the current cycle is always on day 18.
// Ported from scripts/seed_demo_account.py.

export const DEMO_CATEGORIES = [
  { name: "Groceries", color: "#10B981", icon: "ShoppingCart" },
  { name: "Dining & Coffee", color: "#F59E0B", icon: "Utensils" },
  { name: "Housing & Bills", color: "#6366F1", icon: "Home" },
  { name: "Transport & Fuel", color: "#38BDF8", icon: "Car" },
  { name: "Subscriptions", color: "#EC4899", icon: "Repeat" },
  { name: "Shopping", color: "#A855F7", icon: "ShoppingBag" },
  { name: "Entertainment", color: "#14B8A6", icon: "Gamepad2" },
  { name: "Income", color: "#22C55E", icon: "Wallet" },
]

const RULES: [string, string][] = [
  ["Pingo Doce", "Groceries"], ["Continente", "Groceries"], ["Lidl", "Groceries"],
  ["Starbucks", "Dining & Coffee"], ["Uber Eats", "Dining & Coffee"], ["McDonald's", "Dining & Coffee"],
  ["Galp", "Transport & Fuel"], ["Bolt", "Transport & Fuel"], ["Uber", "Transport & Fuel"],
  ["Spotify", "Subscriptions"], ["Netflix", "Subscriptions"], ["Fitness Hut", "Subscriptions"],
  ["Amazon", "Shopping"], ["Zara", "Shopping"], ["Steam", "Entertainment"], ["SALARY", "Income"],
]

// [day of cycle, amount, merchant, category]
type Entry = [number, number, string, string | null]

const PAST_CYCLE: Entry[] = [
  [0, 3200, "SALARY DEPOSIT", "Income"],
  [1, -1150, "Monthly Rent", "Housing & Bills"],
  [2, -58.4, "Pingo Doce", "Groceries"],
  [3, -5.2, "Starbucks", "Dining & Coffee"],
  [4, -10.99, "Spotify", "Subscriptions"],
  [5, -62.1, "Galp", "Transport & Fuel"],
  [6, -18.5, "Uber Eats", "Dining & Coffee"],
  [7, -11.99, "Netflix", "Subscriptions"],
  [8, -47.8, "Continente", "Groceries"],
  [9, -2.99, "Apple iCloud+", "Subscriptions"],
  [9, -18.5, "Claude", "Subscriptions"],
  [10, -9.4, "Bolt", "Transport & Fuel"],
  [11, -34.5, "Amazon", "Shopping"],
  [12, -16.8, "H3", "Dining & Coffee"],
  [13, -63.4, "Electricity & Gas", "Housing & Bills"],
  [14, -52.3, "Lidl", "Groceries"],
  [15, 22, "Sofia — Dinner split", "Income"],
  [16, -54, "Galp", "Transport & Fuel"],
  [17, -14.99, "Steam", "Entertainment"],
  [18, -21.4, "Uber Eats", "Dining & Coffee"],
  [19, -49.6, "Pingo Doce", "Groceries"],
  [21, -38.9, "Fiber Internet", "Housing & Bills"],
  [22, -45.95, "Zara", "Shopping"],
  [23, -11.2, "McDonald's", "Dining & Coffee"],
  [24, -39.9, "Fitness Hut", "Subscriptions"],
  [25, -56.7, "Continente", "Groceries"],
  [26, -8.5, "Bolt", "Transport & Fuel"],
  [27, -26.4, "Decathlon", "Shopping"],
  [28, -5.6, "Starbucks", "Dining & Coffee"],
]

const CURRENT_CYCLE: Entry[] = [
  [0, 3200, "SALARY DEPOSIT", "Income"],
  [1, -1150, "Monthly Rent", "Housing & Bills"],
  [2, -61.2, "Pingo Doce", "Groceries"],
  [3, -5.4, "Starbucks", "Dining & Coffee"],
  [4, -11.99, "Spotify", "Subscriptions"],
  [5, -42, "Galp", "Transport & Fuel"],
  [6, -14.5, "H3", "Dining & Coffee"],
  [7, -11.99, "Netflix", "Subscriptions"],
  [8, -53.4, "Continente", "Groceries"],
  [8, 24.5, "Sofia — Dinner split", "Income"],
  [9, -2.99, "Apple iCloud+", "Subscriptions"],
  [9, -18.5, "Claude", "Subscriptions"],
  [10, -8.6, "Bolt", "Transport & Fuel"],
  [11, -59.95, "Zara", "Shopping"],
  [12, -13.6, "Uber", "Transport & Fuel"],
  [12, -11.45, "McDonald's", "Dining & Coffee"],
  [13, -18.9, "Uber Eats", "Dining & Coffee"],
  [13, -64.2, "Electricity & Gas", "Housing & Bills"],
  [14, -42.15, "Pingo Doce", "Groceries"],
  [14, 38, "Marta — Concert tickets", "Income"],
  [15, -34.9, "Amazon", "Shopping"],
  [15, -4.6, "COMPRA CARTAO", null],
  [16, -12, "PAGAMENTO SERVICOS", null],
  [16, 7.5, "Bruno — Padel court", "Income"],
  [16, -28, "Decathlon", "Shopping"],
  [16, -19.99, "Steam", "Entertainment"],
  [17, -4.9, "A Padaria Portuguesa", "Dining & Coffee"],
  [17, -14.8, "Lidl", "Groceries"],
]

const HOLDINGS = [
  ["Vanguard FTSE All-World UCITS ETF", "VWCE.DE", "stock_etf", 64.5, 117.4, 130.54, "Interactive Brokers", 125, 0.84],
  ["Apple Inc.", "AAPL", "stock_etf", 14.8, 191.2, 212.84, "Interactive Brokers", 98, 1.42],
  ["NVIDIA Corporation", "NVDA", "stock_etf", 19.2, 112.5, 129.17, "Interactive Brokers", 74, 2.95],
  ["Bitcoin", "BTC", "crypto", 0.0255, 68400, 76078.43, "Cold Storage", 62, -1.65],
  ["Physical Gold ETC", "XAU", "commodity", 0.45, 2310, 2555.56, "Xetra-Gold", 50, 0.48],
  ["High-Yield Cash Reserve", "EUR", "cash_equivalent", 1500, 1, 1, "Money Market", 110, 0.01],
] as const

const LIVE_BALANCE = 2482.4
const round = (n: number) => Math.round(n * 100) / 100
export const demoUsername = (seed: string) => `demo-${seed.slice(0, 8)}`

export function buildDemoData(userId: string, categoryIds: Record<string, number>, now = new Date()) {
  const at = (daysFromToday: number) => new Date(now.getTime() + daysFromToday * 86_400_000)
  const day = (daysFromToday: number) => at(daysFromToday).toISOString().slice(0, 10)
  const nowIso = now.toISOString()

  const expenses: {
    user_id: string; date: string; amount: number; merchant: string
    category_id: number | null; source: string; raw_text: string; is_anomaly: boolean
  }[] = []
  const add = (daysFromToday: number, amount: number, merchant: string, category: string | null, source: string) => {
    if (daysFromToday > 0) return
    expenses.push({
      user_id: userId, date: day(daysFromToday), amount: round(amount), merchant,
      category_id: category ? categoryIds[category] : null, source, raw_text: merchant, is_anomaly: false,
    })
  }

  add(-85, -49.9, "Amazon Prime", "Subscriptions", "Android Sync")

  // Four completed cycles, then the active one (started 17 days ago).
  ;[138, 108, 77, 47].forEach((startAgo, cycle) => {
    const jitter = (cycle - 1.5) * 1.4
    for (const [offset, amount, merchant, category] of PAST_CYCLE) {
      const fixed = category === "Subscriptions" || category === "Housing & Bills" || category === "Income"
      add(offset - startAgo, fixed ? amount : amount - jitter * (Math.abs(amount) < 20 ? 0.35 : 0.8), merchant, category, "Statement")
    }
    add(3 - startAgo, -1050, "Portfolio DCA Transfer", "Shopping", "Bank Transfer")
    if (cycle === 2) add(14 - startAgo, -165, "Booking.com", "Entertainment", "Statement")
  })
  for (const [offset, amount, merchant, category] of CURRENT_CYCLE) {
    add(offset - 17, amount, merchant, category, "Android Sync")
  }

  const currentNet = CURRENT_CYCLE.reduce((sum, entry) => sum + entry[1], 0)
  const balances = ([[-137, 1340], [-107, 1485], [-77, 1590], [-47, 1710], [-18, round(LIVE_BALANCE - currentNet)], [0, LIVE_BALANCE]])
    .map(([offset, amount]) => ({ user_id: userId, date: day(offset), amount }))

  const limits: [string, number][] = [
    ["Groceries", 340], ["Dining & Coffee", 190], ["Housing & Bills", 1300],
    ["Transport & Fuel", 120], ["Subscriptions", 110], ["Shopping", 160],
  ]
  // Calendar arithmetic: "30 days ago" can land in the same month and collide.
  const budgets = [0, 1].flatMap((back) => {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1))
    return limits.map(([name, amount]) => ({
      user_id: userId, category_id: categoryIds[name], amount,
      month: month.getUTCMonth() + 1, year: month.getUTCFullYear(),
    }))
  })

  const rules = RULES.map(([keyword, category]) => ({ user_id: userId, keyword, category_id: categoryIds[category] }))

  const assets = HOLDINGS.map(([asset_name, symbol, asset_type, quantity, buy_price, current_price, institution, age, change24h]) => ({
    user_id: userId, asset_name, symbol, asset_type, quantity, buy_price, current_price, currency: "EUR",
    institution, metadata: { source: "demo_seed", change24h, last_synced_at: nowIso },
    created_at: `${day(-age)}T10:00:00Z`,
  }))

  const value = assets.reduce((sum, a) => sum + a.quantity * a.current_price, 0)
  const invested = assets.reduce((sum, a) => sum + a.quantity * a.buy_price, 0)
  const snapshots = Array.from({ length: 121 }, (_, i) => {
    const daysAgo = 120 - i
    const progress = i / 120
    const wave = (Math.sin(progress * 9.5) * 260 + Math.cos(progress * 23) * 145 + Math.sin(progress * 47) * 65) * (0.35 + 0.65 * progress)
    const closing = daysAgo === 0 ? value : round(invested + (value - invested) * progress ** 0.85 + wave * Math.sin(progress * Math.PI))
    const spread = Math.abs(Math.sin(daysAgo * 1.7)) * 120 + 35
    const investedThen = round(daysAgo === 0 ? invested : invested * (0.68 + 0.32 * Math.min(1, progress * 1.25)))
    const cash = daysAgo === 0 ? LIVE_BALANCE : round(1400 + 1082.4 * progress + Math.sin(progress * 15) * 320)
    return {
      user_id: userId, snapshot_date: day(-daysAgo), total_net_worth: round(closing + cash), liquid_cash: cash,
      invested_capital: investedThen, total_gain_loss: round(closing - investedThen),
      min_valuation: round(closing - spread * 0.55), max_valuation: round(closing + spread * 0.45),
      closing_valuation: closing, asset_breakdown: {}, created_at: `${day(-daysAgo)}T21:00:00Z`,
    }
  })

  const memory = (content: string, category: string, createdAgo: number, expiresIn: number) => ({
    id: crypto.randomUUID(), content, category, categoryId: categoryIds[category],
    createdAt: at(-createdAgo).toISOString(), expiresAt: at(expiresIn).toISOString(),
    status: expiresIn > 0 ? "active" : "expired",
  })
  const pocket = (id: string, name: string, targetAmount: number, savedAmount: number, monthlyContribution: number, dueIn: number, color: string) =>
    ({ id, name, targetAmount, savedAmount, monthlyContribution, targetDate: day(dueIn), color })

  const profile = {
    id: userId,
    username: demoUsername(userId),
    full_name: "Alex Costa",
    currency: "EUR",
    language: "en",
    subscription_tier: "PRO",
    onboarding_completed: true,
    paycheck_keyword: "SALARY",
    paycheck_frequency: "monthly",
    target_monthly_income: 3200,
    target_monthly_spend: 1850,
    decay_weight: 0.12,
    chart_curve: "monotone",
    ai_yap_level: "concise",
    ai_journal: {
      memories: [
        memory("Working hybrid 3 days/week — cut fuel & transit spend by 30%", "Transport & Fuel", 5, 12),
        memory("Cooking Mon-Thu before Porto weekend trip", "Dining & Coffee", 3, 8),
        memory("Friend's wedding gift & hotel deposit next Friday", "Entertainment", 2, 5),
        memory("No late-night food delivery this cycle", "Dining & Coffee", 16, -4),
      ],
      pockets: [
        pocket("pocket-emergency", "Emergency Reserve", 5000, 2400, 250, 310, "#10B981"),
        pocket("pocket-porto", "Porto Weekend", 850, 640, 150, 35, "#38BDF8"),
        pocket("pocket-display", "Studio Display (Cash)", 1599, 480, 180, 190, "#A855F7"),
        pocket("pocket-car", "Car Inspection & Insurance", 420, 290, 45, 95, "#F59E0B"),
      ],
      liabilities: [{ id: "liab-auto-loan", name: "Auto Loan", type: "loan", balance: 4200, apr: 4.9, monthlyPayment: 195 }],
      budget_rollovers: { [categoryIds["Groceries"]]: true, [categoryIds["Transport & Fuel"]]: true },
    },
    projection_overrides: [
      { categoryId: categoryIds["Transport & Fuel"], categoryName: "Transport & Fuel", multiplier: 0.7, reason: "Working hybrid 3 days/week" },
      { categoryId: categoryIds["Dining & Coffee"], categoryName: "Dining & Coffee", multiplier: 0.8, reason: "Cooking Mon-Thu before Porto weekend" },
    ],
    subscription_radar_preferences: {
      pinned: [{ id: "pin-domain", merchant: "DOMAIN RENEWAL", amount: 14.4, cadence: "annual", category: "Subscriptions", lastDate: day(-42) }],
      dismissed: [],
      overrides: {},
    },
    updated_at: nowIso,
  }

  return { expenses, balances, budgets, rules, assets, snapshots, profile }
}
