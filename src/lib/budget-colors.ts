// Distinguishable budget colours. No emerald (PRO only) and no red/rose (over-limit).
export const BUDGET_PALETTE = [
  "#3B82F6", "#F59E0B", "#A855F7", "#06B6D4", "#EC4899",
  "#F97316", "#6366F1", "#EAB308", "#A16207", "#94A3B8",
]

const hashName = (name: string) => {
  let h = 0
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}

/**
 * One colour per category: its own colour when no older category already uses it,
 * otherwise a palette colour derived from its name.
 */
export function budgetColors(categories: any[]): Record<string, string> {
  const ordered = [...categories].sort((a, b) =>
    String(a.created_at || "").localeCompare(String(b.created_at || "")) ||
    String(a.name || "").localeCompare(String(b.name || ""))
  )
  const result: Record<string, string> = {}
  const used = new Set<string>()
  const pending: any[] = []

  for (const cat of ordered) {
    const own = String(cat.color || "").toUpperCase()
    if (own && !used.has(own)) {
      result[String(cat.id)] = cat.color
      used.add(own)
    } else {
      pending.push(cat)
    }
  }

  for (const cat of pending) {
    const start = hashName(String(cat.name || ""))
    let color = BUDGET_PALETTE[start % BUDGET_PALETTE.length]
    for (let i = 0; i < BUDGET_PALETTE.length; i++) {
      const candidate = BUDGET_PALETTE[(start + i) % BUDGET_PALETTE.length]
      if (!used.has(candidate)) {
        color = candidate
        break
      }
    }
    result[String(cat.id)] = color
    used.add(color)
  }

  return result
}
