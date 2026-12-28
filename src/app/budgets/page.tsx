import { createClient } from "@/lib/supabase-server"
import { fetchAllUserExpenses } from "@/lib/supabase-queries"
import { BudgetsView } from "@/components/BudgetsView"
import { computeCyclesFromExpenses } from "@/lib/cycles"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

interface PageProps {
  searchParams: Promise<{ cycleId?: string }>
}

export default async function BudgetsPage({ searchParams }: PageProps) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  const [categoriesRes, budgetsRes, expensesRes, profileRes] = await Promise.all([
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", user.id)
      .order("name"),
    supabase
      .from("budgets")
      .select("*")
      .eq("user_id", user.id)
      .order("year", { ascending: false })
      .order("month", { ascending: false }),
    fetchAllUserExpenses(supabase, user.id, {
      select: "id, amount, merchant, date, category_id, is_anomaly",
      ascending: false,
    }),
    supabase
      .from("profiles")
      .select("paycheck_keyword, paycheck_frequency")
      .eq("id", user.id)
      .maybeSingle()
  ])

  const allExpenses = expensesRes.data || []
  const cycles = computeCyclesFromExpenses(allExpenses, profileRes.data || undefined)

  const selectedCycle = params.cycleId 
    ? (cycles.find(c => c.id === params.cycleId) || cycles[0]) 
    : cycles[0]

  return (
    <BudgetsView 
      categories={categoriesRes.data || []}
      budgets={budgetsRes.data || []}
      expenses={allExpenses}
      cycles={cycles || []}
      currentCycleId={selectedCycle?.id || ""}
    />
  )
}
