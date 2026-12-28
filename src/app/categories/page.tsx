import { createClient } from "@/lib/supabase-server"
import { fetchAllUserExpenses } from "@/lib/supabase-queries"
import { CategoriesView } from "@/components/CategoriesView"
import { computeCyclesFromExpenses } from "@/lib/cycles"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

interface PageProps {
  searchParams: Promise<{ cycleId?: string }>
}

export default async function CategoriesPage({ searchParams }: PageProps) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  const [profileRes, expensesRes, categoriesRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("paycheck_keyword, paycheck_frequency")
      .eq("id", user.id)
      .maybeSingle(),
    fetchAllUserExpenses(supabase, user.id, {
      select: "id, amount, merchant, date, category_id, is_anomaly, raw_text",
      ascending: false,
    }),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", user.id)
      .order("name")
  ])

  const allExpenses = expensesRes.data || []
  const cycles = computeCyclesFromExpenses(allExpenses, profileRes.data || undefined)

  const selectedCycle = params.cycleId 
    ? (cycles.find(c => c.id === params.cycleId) || cycles[0]) 
    : cycles[0]

  return (
    <CategoriesView 
      expenses={allExpenses} 
      categories={categoriesRes.data || []}
      cycles={cycles || []}
      currentCycleId={selectedCycle?.id || ""}
    />
  )
}
