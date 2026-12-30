import { createClient } from "@/lib/supabase-server"
import { fetchAllUserExpenses } from "@/lib/supabase-queries"
import { computeCyclesFromExpenses } from "@/lib/cycles"
import { DashboardView } from "@/components/DashboardView"
import { OnboardingView } from "@/components/OnboardingView"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

interface PageProps {
  searchParams: Promise<{ cycleId?: string; onboarding?: string; force_onboarding?: string; resolveTxId?: string; preview_empty?: string }>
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
      label: `Cycle: 01 ${now.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })} - Present`,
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

  return (
    <DashboardView
      allExpenses={allExpenses}
      expenses={allExpenses}
      categories={categories}
      budgets={budgets}
      balances={balances}
      cycles={cycles}
      currentCycleId={selectedCycle.id}
      paycheckKeyword={paycheckKeyword}
      targetMonthlyIncome={parseFloat(profile?.target_monthly_income) || 2500}
      targetMonthlySpend={parseFloat(profile?.target_monthly_spend) || 1500}
    />
  )
}
