import { SupabaseClient } from "@supabase/supabase-js"

const PAGE_SIZE = 1000

export interface FetchExpensesOptions {
  select?: string
  ascending?: boolean
  gteDate?: string
  ltDate?: string
  /** "main" leaves out separate cards, so they never move the main balance. */
  scope?: "main" | "all"
  /** Only this card's transactions. */
  walletId?: string
}

/**
 * Fetches ALL rows from `tracker_expense` for a user, bypassing Supabase PostgREST's
 * 1,000-row per-request cap via deterministic pagination (ordered by `date`, then `id`).
 *
 * - <= 1,000 rows: 1 round-trip
 * - > 1,000 rows: 2 round-trips (first page + count, then remaining pages in parallel)
 */
export async function fetchAllUserExpenses<T = any>(
  supabase: SupabaseClient,
  userId: string,
  options: FetchExpensesOptions = {}
): Promise<{ data: T[]; error: any }> {
  const {
    select = "*",
    ascending = false,
    gteDate,
    ltDate,
    scope = "main",
    walletId,
  } = options

  const buildQuery = (from: number, to: number, withCount = false) => {
    let query = supabase
      .from("tracker_expense")
      .select(select, withCount ? { count: "exact" } : undefined)
      .eq("user_id", userId)

    if (walletId) query = query.eq("wallet_id", walletId)
    else if (scope === "main") query = query.is("wallet_id", null)
    if (gteDate) query = query.gte("date", gteDate)
    if (ltDate) query = query.lt("date", ltDate)

    return query
      .order("date", { ascending })
      .order("id", { ascending })
      .range(from, to)
  }

  const firstRes = await buildQuery(0, PAGE_SIZE - 1, true)
  if (firstRes.error) {
    return { data: [], error: firstRes.error }
  }

  const firstBatch = (firstRes.data || []) as T[]
  const totalCount = firstRes.count

  if (
    firstBatch.length < PAGE_SIZE ||
    (typeof totalCount === "number" && totalCount <= firstBatch.length)
  ) {
    return { data: firstBatch, error: null }
  }

  if (typeof totalCount === "number" && totalCount > firstBatch.length) {
    const remainingRanges: [number, number][] = []
    for (let offset = PAGE_SIZE; offset < totalCount; offset += PAGE_SIZE) {
      remainingRanges.push([offset, offset + PAGE_SIZE - 1])
    }

    const remainingResults = await Promise.all(
      remainingRanges.map(([from, to]) => buildQuery(from, to, false))
    )

    const allRows: T[] = [...firstBatch]
    for (const res of remainingResults) {
      if (res.error) {
        return { data: allRows, error: res.error }
      }
      if (res.data) {
        allRows.push(...(res.data as T[]))
      }
    }
    return { data: allRows, error: null }
  }

  const allRows: T[] = [...firstBatch]
  let offset = PAGE_SIZE
  while (true) {
    const res = await buildQuery(offset, offset + PAGE_SIZE - 1, false)
    if (res.error) {
      return { data: allRows, error: res.error }
    }
    const batch = (res.data || []) as T[]
    allRows.push(...batch)
    if (batch.length < PAGE_SIZE) break
    offset += PAGE_SIZE
  }

  return { data: allRows, error: null }
}
