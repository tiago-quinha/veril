import { t as tr } from "@/lib/i18n"
import { SupabaseClient } from "@supabase/supabase-js"

export interface Cycle {
  id: string
  label: string
  startDate: string
  endDate: string | null
  paycheckAmount: number
}

/**
 * Pure in-memory cycle builder from an already-fetched expense list + profile metadata.
 * Eliminates redundant sequential Postgres queries on Server Component routes.
 */
export function computeCyclesFromExpenses(
  expenses: { id?: any; amount: any; merchant?: string | null; date: string }[],
  profile?: { paycheck_keyword?: string | null; paycheck_frequency?: string | null }
): Cycle[] {
  const keyword = (profile?.paycheck_keyword || "SALARY").trim()
  const frequency = (profile?.paycheck_frequency || "monthly").toLowerCase()
  const isCalendarMode = keyword === "MONTHLY" || frequency === "calendar" || frequency === "monthly_calendar"
  const kwLower = keyword.toLowerCase()

  const paychecks = !isCalendarMode
    ? expenses
        .filter((e) => (e.merchant || "").toLowerCase().includes(kwLower) && parseFloat(e.amount) > 0)
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    : []

  let baseCycles: Cycle[] = []

  if (!isCalendarMode && paychecks.length > 0) {
    const clusterDaysThreshold = frequency === "weekly" ? 2 : frequency === "biweekly" ? 5 : 19 // a Christmas or holiday allowance falls inside the month it is paid in
    const clusters: { startDate: string; paycheckAmount: number }[] = []

    for (const pc of paychecks) {
      const pcDate = new Date(pc.date)
      const amt = parseFloat(pc.amount) || 0
      if (clusters.length === 0) {
        clusters.push({ startDate: pc.date, paycheckAmount: amt })
      } else {
        const lastCluster = clusters[clusters.length - 1]
        const lastDate = new Date(lastCluster.startDate)
        const diffDays = Math.abs((pcDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24))
        if (diffDays <= clusterDaysThreshold) {
          lastCluster.paycheckAmount += amt
        } else {
          clusters.push({ startDate: pc.date, paycheckAmount: amt })
        }
      }
    }

    baseCycles = clusters.map((c, index) => {
      const startDate = new Date(c.startDate)
      const nextCluster = clusters[index + 1]
      const endDateForLabel = nextCluster
        ? new Date(new Date(nextCluster.startDate).getTime() - 86400000)
        : new Date()
      const startMonthStr = startDate.toLocaleDateString("en-GB", { month: "short" }).replace(/Sept/g, "Sep")
      const endMonthStr = endDateForLabel.toLocaleDateString("en-GB", { month: "short" }).replace(/Sept/g, "Sep")
      return {
        id: `pc-${index + 1}`,
        label: `Cycle: ${startDate.getUTCDate().toString().padStart(2, "0")} ${startMonthStr} - ${nextCluster ? endDateForLabel.getUTCDate().toString().padStart(2, "0") + " " + endMonthStr : "Present"}`,
        startDate: c.startDate,
        endDate: nextCluster ? nextCluster.startDate : null,
        paycheckAmount: c.paycheckAmount,
      }
    })

    if (baseCycles.length > 0) {
      const firstPcDate = new Date(baseCycles[0].startDate)
      if (firstPcDate.getUTCDate() > 1) {
        const initialDateObj = new Date(Date.UTC(firstPcDate.getUTCFullYear(), firstPcDate.getUTCMonth(), 1))
        const initialEndObj = new Date(firstPcDate.getTime() - 86400000)
        const initStartMonth = initialDateObj.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).replace(/Sept/g, "Sep")
        const initEndMonth = initialEndObj.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).replace(/Sept/g, "Sep")
        baseCycles.unshift({
          id: "pc-0",
          label: `Cycle: 01 ${initStartMonth} - ${initialEndObj.getUTCDate().toString().padStart(2, "0")} ${initEndMonth}`,
          startDate: initialDateObj.toISOString(),
          endDate: baseCycles[0].startDate,
          paycheckAmount: 0,
        })
      }
    }
  } else if (expenses.length > 0) {
    let earliestTs = Infinity
    for (const e of expenses) {
      const ts = Date.parse(e.date)
      if (!isNaN(ts) && ts < earliestTs) earliestTs = ts
    }
    if (earliestTs !== Infinity) {
      const firstDate = new Date(earliestTs)
      const today = new Date()
      let current = new Date(today.getFullYear(), today.getMonth(), 1)
      let count = 0
      while (current >= new Date(firstDate.getFullYear(), firstDate.getMonth(), 1) && count < 12) {
        const monthStart = new Date(current.getFullYear(), current.getMonth(), 1)
        const monthEnd = new Date(current.getFullYear(), current.getMonth() + 1, 0)
        baseCycles.push({
          id: `mo-${current.getFullYear()}-${current.getMonth() + 1}`,
          label: `Monthly: ${monthStart.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`,
          startDate: monthStart.toISOString(),
          endDate: new Date(monthEnd.getTime() + 86400000).toISOString(),
          paycheckAmount: 0,
        })
        current = new Date(current.getFullYear(), current.getMonth() - 1, 1)
        count++
      }
      baseCycles.reverse()
    }
  }

  if (baseCycles.length === 0) {
    const today = new Date()
    for (let i = 0; i < 4; i++) {
      const current = new Date(today.getFullYear(), today.getMonth() - i, 1)
      const monthStart = new Date(Date.UTC(current.getFullYear(), current.getMonth(), 1))
      const monthEnd = new Date(Date.UTC(current.getFullYear(), current.getMonth() + 1, 0, 23, 59, 59))
      const isCurrentMonth = i === 0
      const startMonth = monthStart.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).replace(/Sept/g, "Sep")
      const endDay = monthEnd.getUTCDate().toString().padStart(2, "0")
      const endMonth = monthEnd.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).replace(/Sept/g, "Sep")
      baseCycles.push({
        id: `mo-${current.getFullYear()}-${current.getMonth() + 1}`,
        label: isCurrentMonth
          ? `Cycle: 01 ${startMonth} - Present`
          : `Cycle: 01 ${startMonth} - ${endDay} ${endMonth}`,
        startDate: monthStart.toISOString(),
        endDate: isCurrentMonth ? null : monthEnd.toISOString(),
        paycheckAmount: 0,
      })
    }
    return baseCycles
  }

  return [...baseCycles].reverse()
}

export async function getCycles(
  supabase: SupabaseClient, 
  userId: string,
  cachedProfile?: { paycheck_keyword?: string | null; paycheck_frequency?: string | null }
): Promise<Cycle[]> {
  // 1. Fetch user profile for keyword and frequency if not provided
  let keyword = cachedProfile?.paycheck_keyword || null
  let frequency = (cachedProfile?.paycheck_frequency || "monthly").toLowerCase()

  if (!keyword) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("paycheck_keyword, paycheck_frequency")
      .eq("id", userId)
      .single()

    keyword = profile?.paycheck_keyword || "SALARY"
    frequency = (profile?.paycheck_frequency || "monthly").toLowerCase()
  }

  const isCalendarMode = keyword === "MONTHLY" || frequency === "calendar" || frequency === "monthly_calendar"

  // 2. Identify cycles by Paycheck (selecting only required columns)
  const { data: paychecks } = await supabase
    .from("tracker_expense")
    .select("id, amount, merchant, date")
    .eq("user_id", userId).is("wallet_id", null)
    .ilike("merchant", `%${keyword}%`)
    .order("date", { ascending: true })

  let baseCycles: Cycle[] = []

  if (!isCalendarMode && paychecks && paychecks.length > 0) {
      // Dynamic clustering threshold based on user's selected payroll cadence
      // Weekly: <= 2d (keeps 7d cycles distinct, merges same-day/weekend splits)
      // Bi-Weekly: <= 5d (keeps 14d cycles distinct, merges same-week bonuses)
      // Monthly: <= 19d (merges mid-month allowances / 14th month salary)
      const clusterDaysThreshold = frequency === "weekly" ? 2 : frequency === "biweekly" ? 5 : 19

      const clusters: {
        startDate: string
        paycheckAmount: number
      }[] = []

      for (const pc of paychecks) {
        const pcDate = new Date(pc.date)
        const amt = parseFloat(pc.amount) || 0
        if (amt <= 0) continue

        if (clusters.length === 0) {
          clusters.push({ startDate: pc.date, paycheckAmount: amt })
        } else {
          const lastCluster = clusters[clusters.length - 1]
          const lastDate = new Date(lastCluster.startDate)
          const diffDays = Math.abs((pcDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24))

          if (diffDays <= clusterDaysThreshold) {
            // Same cycle payroll cluster -> merge & sum income
            lastCluster.paycheckAmount += amt
          } else {
            // New distinct cycle boundary based on user's payroll cadence
            clusters.push({ startDate: pc.date, paycheckAmount: amt })
          }
        }
      }

      baseCycles = clusters.map((c, index) => {
        const startDate = new Date(c.startDate)
        const nextCluster = clusters[index + 1]
        const endDateForLabel = nextCluster 
          ? new Date(new Date(nextCluster.startDate).getTime() - 86400000)
          : new Date()

        const startMonthStr = startDate.toLocaleDateString('en-GB', { month: 'short' }).replace(/Sept/g, 'Sep')
        const endMonthStr = endDateForLabel.toLocaleDateString('en-GB', { month: 'short' }).replace(/Sept/g, 'Sep')

        return {
          id: `pc-${index + 1}`,
          label: `Cycle: ${startDate.getUTCDate().toString().padStart(2, '0')} ${startMonthStr} - ${nextCluster ? endDateForLabel.getUTCDate().toString().padStart(2, '0') + ' ' + endMonthStr : "Present"}`,
          startDate: c.startDate,
          endDate: nextCluster ? nextCluster.startDate : null,
          paycheckAmount: c.paycheckAmount
        }
      })
      
      // Add initial opening cycle dynamically based on first paycheck month start (only if first paycheck is after the 1st)
      if (baseCycles.length > 0) {
        const firstPcDate = new Date(baseCycles[0].startDate)
        if (firstPcDate.getUTCDate() > 1) {
          const initialDateObj = new Date(Date.UTC(firstPcDate.getUTCFullYear(), firstPcDate.getUTCMonth(), 1))
          const initialCycleStart = initialDateObj.toISOString()
          const initialEndObj = new Date(firstPcDate.getTime() - 86400000)
          const initStartMonth = initialDateObj.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }).replace(/Sept/g, 'Sep')
          const initEndMonth = initialEndObj.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }).replace(/Sept/g, 'Sep')
          const initialCycle: Cycle = {
              id: "pc-0",
              label: `Cycle: 01 ${initStartMonth} - ${initialEndObj.getUTCDate().toString().padStart(2, '0')} ${initEndMonth}`,
              startDate: initialCycleStart,
              endDate: baseCycles[0].startDate,
              paycheckAmount: 0
          }
          baseCycles.unshift(initialCycle)
        }
      }
  } else {
      // Logic B: Monthly Fallback
      const { data: anyExpenses } = await supabase
        .from("tracker_expense")
        .select("date")
        .eq("user_id", userId).is("wallet_id", null)
        .order("date", { ascending: true })
        .limit(1)

      if (anyExpenses && anyExpenses.length > 0) {
          const firstDate = new Date(anyExpenses[0].date)
          const today = new Date()
          
          let current = new Date(today.getFullYear(), today.getMonth(), 1)
          let count = 0
          while (current >= new Date(firstDate.getFullYear(), firstDate.getMonth(), 1) && count < 12) {
              const monthStart = new Date(current.getFullYear(), current.getMonth(), 1)
              const monthEnd = new Date(current.getFullYear(), current.getMonth() + 1, 0)
              
              baseCycles.push({
                  id: `mo-${current.getFullYear()}-${current.getMonth() + 1}`,
                  label: `Monthly: ${monthStart.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`,
                  startDate: monthStart.toISOString(),
                  endDate: new Date(monthEnd.getTime() + 86400000).toISOString(),
                  paycheckAmount: 0
              })
              current = new Date(current.getFullYear(), current.getMonth() - 1, 1)
              count++
          }
          baseCycles.reverse();
      }
  }

  // Fallback when user has 0 transactions: generate current and previous monthly cycles starting from Day 1
  if (baseCycles.length === 0) {
    const today = new Date();
    for (let i = 0; i < 4; i++) {
      const current = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const monthStart = new Date(Date.UTC(current.getFullYear(), current.getMonth(), 1));
      const monthEnd = new Date(Date.UTC(current.getFullYear(), current.getMonth() + 1, 0, 23, 59, 59));

      const isCurrentMonth = i === 0;
      const startDay = "01";
      const startMonth = monthStart.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).replace(/Sept/g, "Sep");
      const endDay = monthEnd.getUTCDate().toString().padStart(2, "0");
      const endMonth = monthEnd.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).replace(/Sept/g, "Sep");

      baseCycles.push({
        id: `mo-${current.getFullYear()}-${current.getMonth() + 1}`,
        label: isCurrentMonth
          ? `Cycle: ${startDay} ${startMonth} - Present`
          : `Cycle: ${startDay} ${startMonth} - ${endDay} ${endMonth}`,
        startDate: monthStart.toISOString(),
        endDate: isCurrentMonth ? null : monthEnd.toISOString(),
        paycheckAmount: 0,
      });
    }
    // baseCycles was pushed newest to oldest, so return directly
    return baseCycles;
  }

  return [...baseCycles].reverse(); // Most recent first
}
