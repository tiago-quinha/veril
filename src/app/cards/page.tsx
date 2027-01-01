import { createClient } from "@/lib/supabase-server"
import { CardsView } from "@/components/CardsView"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export default async function CardsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")

  return <CardsView />
}
