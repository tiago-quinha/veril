import { Metadata } from "next"
import { createClient } from "@/lib/supabase-server"
import { fetchAllUserExpenses } from "@/lib/supabase-queries"
import { RadarPageView } from "@/components/RadarPageView"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Subscription Radar — Veril",
  description: "Detect recurring subscriptions, monitor silent price increases, and track upcoming renewals across all accounts.",
}

export default async function RadarPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  const [expensesRes, categoriesRes] = await Promise.all([
    fetchAllUserExpenses(supabase, user.id, {
      select: "id, amount, merchant, date, category_id, is_anomaly, source",
      ascending: false,
    }),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", user.id)
      .order("name")
  ])

  return (
    <RadarPageView 
      expenses={expensesRes.data || []} 
      categories={categoriesRes.data || []}
    />
  )
}
