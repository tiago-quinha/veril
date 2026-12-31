import { createClient } from "@/lib/supabase-server"
import { fetchAllUserExpenses } from "@/lib/supabase-queries"
import { VerilAIPageView } from "@/components/VerilAIPageView"
import { getCycles } from "@/lib/cycles"
import { normalizeJournal } from "@/lib/journal-utils"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

interface PageProps {
  searchParams: Promise<{ cycleId?: string }>
}

export default async function MemoryPage({ searchParams }: PageProps) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  const [cycles, categoriesRes, profileRes] = await Promise.all([
    getCycles(supabase, user.id),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", user.id)
      .order("name"),
    supabase
      .from("profiles")
      .select("ai_journal")
      .eq("id", user.id)
      .single()
  ])

  const fallbackCycle = {
    id: 'mo-current',
    label: 'Current Cycle',
    startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString(),
    endDate: null,
    paycheckAmount: 0
  }

  const selectedCycle = (params.cycleId
    ? cycles.find(c => c.id === params.cycleId)
    : undefined) || cycles[0] || fallbackCycle

  const startDateStr = selectedCycle.startDate
  const endDateStr = selectedCycle.endDate || '9999-12-31'

  const { data: expenses } = await fetchAllUserExpenses(supabase, user.id, {
    select: "id, amount, merchant, date, category_id, is_anomaly",
    ascending: false,
    gteDate: startDateStr,
    ltDate: endDateStr,
  })

  const initialMemories = normalizeJournal(profileRes.data?.ai_journal)

  return (
    <VerilAIPageView 
      cycleData={selectedCycle}
      expenses={expenses || []}
      categories={categoriesRes.data || []}
      initialMemories={initialMemories}
    />
  )
}
