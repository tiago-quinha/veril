import { createClient } from "@/lib/supabase-server"
import { BudgetsView } from "@/components/BudgetsView"
import { getCycles } from "@/lib/cycles"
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

  const [categoriesRes, budgetsRes, expensesRes, cycles] = await Promise.all([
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
    supabase
      .from("tracker_expense")
      .select("id, amount, merchant, date, category_id, is_anomaly")
      .eq("user_id", user.id)
      .order("date", { ascending: false }),
    getCycles(supabase, user.id)
  ])

  const selectedCycle = params.cycleId 
    ? (cycles.find(c => c.id === params.cycleId) || cycles[0]) 
    : cycles[0]

  return (
    <BudgetsView 
      categories={categoriesRes.data || []}
      budgets={budgetsRes.data || []}
      expenses={expensesRes.data || []}
      cycles={cycles || []}
      currentCycleId={selectedCycle?.id || ""}
    />
  )
}
