import { createClient } from "@/lib/supabase-server"
import { fetchAllUserExpenses } from "@/lib/supabase-queries"
import { ExpensesView } from "@/components/ExpensesView"
import { computeCyclesFromExpenses } from "@/lib/cycles"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

interface PageProps {
  searchParams: Promise<{ cycleId?: string }>
}

export default async function ExpensesPage({ searchParams }: PageProps) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  const [expensesRes, categoriesRes, rulesRes, profileRes] = await Promise.all([
    fetchAllUserExpenses(supabase, user.id, {
      select: "id, amount, merchant, date, source, category_id, raw_text, is_anomaly",
      ascending: false,
    }),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", user.id)
      .order("name"),
    supabase
      .from("merchant_rules")
      .select("*")
      .eq("user_id", user.id)
      .order("keyword"),
    supabase
      .from("profiles")
      .select("paycheck_keyword, paycheck_frequency")
      .eq("id", user.id)
      .maybeSingle()
  ])

  const allExpenses = expensesRes.data || []
  const cycles = computeCyclesFromExpenses(allExpenses, profileRes.data || undefined)

  return (
    <ExpensesView 
      initialExpenses={allExpenses} 
      categories={categoriesRes.data || []} 
      initialRules={rulesRes.data || []}
      cycles={cycles || []}
      currentCycleId={params.cycleId}
    />
  )
}
