import { createClient } from "@/lib/supabase-server"
import { PocketsView } from "@/components/PocketsView"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export default async function PocketsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  return <PocketsView />
}
