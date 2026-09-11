import { createClient } from "@/lib/supabase-server"
import { DedicatedPushResolver } from "@/components/DedicatedPushResolver"
import { isUnnamedTransaction } from "@/components/UnnamedTransactionResolver"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function ResolvePage({ params }: PageProps) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect(`/login?redirectTo=/resolve/${id}`)
  }

  let txToResolve: any = null

  if (id === "demo") {
    txToResolve = {
      id: "demo",
      amount: -14.50,
      merchant: "Santander Outflow",
      date: new Date().toISOString().split("T")[0],
      category_id: null,
      raw_text: "Santander Push: Compra com cartao 14.50 EUR"
    }
  } else {
    const numId = parseInt(id, 10)
    const isPureNumber = !isNaN(numId) && String(numId) === id.trim()

    if (isPureNumber) {
      // 1. Fetch exact transaction by integer ID
      const { data: foundTx } = await supabase
        .from("tracker_expense")
        .select("*")
        .eq("id", numId)
        .eq("user_id", user.id)
        .maybeSingle()

      txToResolve = foundTx
    } else {
      // 2. Fetch by reference key / idempotency key inside raw_text
      const { data: refTx } = await supabase
        .from("tracker_expense")
        .select("*")
        .eq("user_id", user.id)
        .ilike("raw_text", `%${id}%`)
        .order("date", { ascending: false })
        .limit(1)
        .maybeSingle()

      txToResolve = refTx
    }

    // 3. Fallback: fetch most recent unnamed transaction
    if (!txToResolve) {
      const { data: latestUnnamed } = await supabase
        .from("tracker_expense")
        .select("*")
        .eq("user_id", user.id)
        .or("merchant.ilike.%unknown%,merchant.ilike.%compra%,merchant.ilike.%movimento%,merchant.ilike.%pagamento%,merchant.ilike.%device ingestion%,merchant.ilike.%santander%,merchant.ilike.%transaction%")
        .order("date", { ascending: false })
        .limit(1)
        .maybeSingle()

      txToResolve = latestUnnamed
    }
  }

  // If no transaction exists or the transaction is already fully resolved, redirect to dashboard
  if (!txToResolve || (txToResolve.id !== "demo" && !isUnnamedTransaction(txToResolve))) {
    redirect("/")
  }

  // Fetch categories, recent merchants for 1-tap chips, and user currency in parallel
  const [categoriesRes, recentTxRes, profileRes] = await Promise.all([
    supabase.from("categories").select("*").eq("user_id", user.id).order("name"),
    supabase.from("tracker_expense").select("merchant, category_id").eq("user_id", user.id).order("date", { ascending: false }).limit(60),
    supabase.from("profiles").select("currency").eq("id", user.id).maybeSingle()
  ])

  const categories = categoriesRes.data || []
  const counts = new Map<string, { name: string; count: number; categoryId: number | null }>()
  const genericNames = new Set([
    "UNKNOWN MERCHANT", "COMPRA CARTAO", "COMPRA", "MOVIMENTO", 
    "PAGAMENTO", "PAGAMENTO SERVICOS", "TRANSFERENCIA", "DEBITO DIRECTO",
    "DEVICE INGESTION", "TRANSACTION", "EXPENSE", "INCOME"
  ])
  
  ;(recentTxRes.data || []).forEach((tx: any) => {
    const nameUpper = (tx.merchant || "").trim().toUpperCase()
    if (nameUpper && nameUpper.length > 2 && !genericNames.has(nameUpper) && !nameUpper.startsWith("COMPRA CARTAO")) {
      const current = counts.get(nameUpper) || { name: nameUpper, count: 0, categoryId: tx.category_id }
      counts.set(nameUpper, { name: nameUpper, count: current.count + 1, categoryId: tx.category_id || current.categoryId })
    }
  })

  const frequentMerchants = Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map((meta) => ({ name: meta.name.toUpperCase(), categoryId: meta.categoryId }))

  const currencySymbol = profileRes.data?.currency === "USD" ? "$" : profileRes.data?.currency === "GBP" ? "£" : "€"

  return (
    <DedicatedPushResolver
      transaction={txToResolve}
      categories={categories}
      frequentMerchants={frequentMerchants}
      currencySymbol={currencySymbol}
    />
  )
}
