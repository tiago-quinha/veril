import { createClient } from "@/lib/supabase-server"
import { CategoriesView } from "@/components/CategoriesView"
import { getCycles } from "@/lib/cycles"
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

  const cycles = await getCycles(supabase, user.id)
  const selectedCycle = params.cycleId 
    ? (cycles.find(c => c.id === params.cycleId) || cycles[0]) 
    : cycles[0]

  const [expensesRes, categoriesRes] = await Promise.all([
    supabase
      .from("tracker_expense")
      .select("*")
      .eq("user_id", user.id)
      .order("date", { ascending: false }),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", user.id)
      .order("name")
  ])

  return (
    <CategoriesView 
      expenses={expensesRes.data || []} 
      categories={categoriesRes.data || []}
      cycles={cycles || []}
      currentCycleId={selectedCycle?.id || ""}
    />
  )
}
