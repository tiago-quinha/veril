import { createClient } from "@/lib/supabase-server"
import { fetchAllUserExpenses } from "@/lib/supabase-queries"
import { VerilAIPageView } from "@/components/VerilAIPageView"
import { getCycles } from "@/lib/cycles"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

interface PageProps {
  searchParams: Promise<{ cycleId?: string }>
}

export default async function VerilAIPage({ searchParams }: PageProps) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  const [cycles, categoriesRes] = await Promise.all([
    getCycles(supabase, user.id),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", user.id)
      .order("name")
  ])

  const selectedCycle = params.cycleId
    ? cycles.find(c => c.id === params.cycleId) || cycles[0]
    : cycles[0]

  const startDateStr = selectedCycle.startDate
  const endDateStr = selectedCycle.endDate || '9999-12-31'

  const { data: expenses } = await fetchAllUserExpenses(supabase, user.id, {
    select: "id, amount, merchant, date, category_id, is_anomaly",
    ascending: false,
    gteDate: startDateStr,
    ltDate: endDateStr,
  })

  return (
    <VerilAIPageView 
      cycleData={selectedCycle}
      expenses={expenses || []}
      categories={categoriesRes.data || []}
    />
  )
}
