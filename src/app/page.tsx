import { CardSwitcher } from "@/components/CardSwitcher"
import { walletBalance } from "@/lib/wallets"
import { createClient } from "@/lib/supabase-server"
import { fetchAllUserExpenses } from "@/lib/supabase-queries"
import { computeCyclesFromExpenses } from "@/lib/cycles"
import { DashboardView } from "@/components/DashboardView"
import { OnboardingView } from "@/components/OnboardingView"
import { redirect } from "next/navigation"
import { getLocale, t as tr } from "@/lib/i18n"

export const dynamic = "force-dynamic"

interface PageProps {
  searchParams: Promise<{ cycleId?: string; card?: string; onboarding?: string; force_onboarding?: string; resolveTxId?: string; preview_empty?: string }>
}

export default async function DashboardPage({ searchParams }: PageProps) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  // 1. Fast-Path: Isolated Push Notification Capture Resolution
  // Automatically routes to dedicated sub-50ms resolver page, saving all heavy dashboard computation
  if (params?.resolveTxId) {
    redirect(`/resolve/${params.resolveTxId}`)
  }

  // 2. Fetch user profile, cycles, and complete dataset in a single parallel batch
  const [profileRes, allTxRes, categoriesRes, budgetsRes, balancesRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("onboarding_completed, target_monthly_income, target_monthly_spend, paycheck_keyword, paycheck_frequency")
      .eq("id", user.id)
      .single(),
    fetchAllUserExpenses(supabase, user.id, {
      select: "id, amount, merchant, date, category_id, is_anomaly, source",
      ascending: false,
    }),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", user.id)
      .order("name"),
    supabase
      .from("budgets")
      .select("*")
      .eq("user_id", user.id),
    supabase
      .from("account_balance")
      .select("*")
      .eq("user_id", user.id)
      .order("date", { ascending: false })
  ])

  const profile = profileRes.data

  // Strict Onboarding Check: Only enter Onboarding if explicitly requested or if profile exists and onboarding_completed === false.
  // Never trigger Onboarding on network timeout / null profile for existing authenticated sessions.
  const isExplicitOnboarding = params?.onboarding === "true" || params?.force_onboarding === "true"
  const isFreshUnonboardedUser = profile !== null && profile !== undefined && profile?.onboarding_completed === false

  if (isExplicitOnboarding || isFreshUnonboardedUser) {
    return <OnboardingView />
  }

  // Compute cycles in memory from already-fetched dataset (0 extra Postgres round-trips!)
  const isDevEmptyPreview = process.env.NODE_ENV === "development" && params?.preview_empty === "true"
  const allExpenses = isDevEmptyPreview ? [] : (allTxRes.data || [])
  const cycles = computeCyclesFromExpenses(allExpenses, profile || undefined)

  if (cycles.length === 0) {
    const now = new Date()
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
    cycles.push({
      id: "default-0",
      label: `Cycle: 01 ${now.toLocaleDateString(getLocale(), { month: 'short', timeZone: 'UTC' })} - ${tr("Present")}`,
      startDate: startOfMonth,
      endDate: null,
      paycheckAmount: 0
    })
  }

  // 3. Determine selected cycle
  const selectedCycle = params.cycleId
    ? cycles.find(c => c.id === params.cycleId) || cycles[0]
    : cycles[0]

  const categories = categoriesRes.data || []
  const balances = isDevEmptyPreview ? [] : (balancesRes.data || [])
  const budgets = budgetsRes.data || []
  const paycheckKeyword = profile?.paycheck_keyword || "SALARY"

  // Separate cards: the same dashboard and the same maths, fed with one card's money
  const { data: wallets } = await supabase
    .from("wallets")
    .select("id, name, style, opening_balance, opening_date")
    .eq("user_id", user.id)
    .order("created_at")
  const card = wallets?.find((w) => w.id === params?.card)
  let shown = allExpenses
  let shownBalances: any[] = balances
  let cardSpendLimit: number | undefined
  if (card) {
    const { data } = await fetchAllUserExpenses(supabase, user.id, {
      select: "id, amount, merchant, date, category_id, is_anomaly, source, wallet_id",
      ascending: false,
      walletId: card.id,
    })
    const since = new Date(card.opening_date).getTime()
    shown = (data || []).filter((t: any) => new Date(t.date).getTime() >= since)
    // dated before the first cycle so the chart starts from what the card held
    shownBalances = [{ amount: card.opening_balance, date: cycles[cycles.length - 1].startDate }]
    // a card has no monthly target: what is on it is the limit
    const spent = shown.reduce((sum: number, t: any) => sum + Math.max(0, -Number(t.amount)), 0)
    cardSpendLimit = Math.max(1, walletBalance(card, shown) + spent)
  }

  return (
    <DashboardView
      key={card?.id ?? "main"}
      cardId={card?.id}
      accountSwitcher={wallets && wallets.length > 0 ? <CardSwitcher cards={wallets} activeId={card?.id ?? null} /> : null}
      spendLimitOverride={cardSpendLimit}
      allExpenses={shown}
      expenses={shown}
      categories={categories}
      budgets={card ? [] : budgets}
      balances={shownBalances}
      cycles={cycles}
      currentCycleId={selectedCycle.id}
      paycheckKeyword={paycheckKeyword}
      targetMonthlyIncome={parseFloat(profile?.target_monthly_income) || 2500}
      targetMonthlySpend={parseFloat(profile?.target_monthly_spend) || 1500}
    />
  )
}
