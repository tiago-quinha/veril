export const DEFAULT_CATEGORIES = [
  { name: "Supermercado", color: "#10B981", icon: "ShoppingCart" },
  { name: "Restauração e cafés", color: "#F59E0B", icon: "Utensils" },
  { name: "Casa e contas", color: "#6366F1", icon: "Home" },
  { name: "Transportes", color: "#38BDF8", icon: "Car" },
  { name: "Subscrições", color: "#EC4899", icon: "Repeat" },
  { name: "Compras", color: "#A855F7", icon: "ShoppingBag" },
  { name: "Saúde", color: "#F43F5E", icon: "HeartPulse" },
  { name: "Lazer", color: "#14B8A6", icon: "Gamepad2" },
  { name: "Rendimentos", color: "#22C55E", icon: "Wallet" },
]

// Merchant fallbacks ask for a kind of category; the user's list may be in Portuguese or English.
const ALIASES: Record<string, string[]> = {
  food: ["food", "groceries", "supermercado", "alimentação"],
  dining: ["dining", "dining & coffee", "restauração e cafés", "restaurantes", "food", "alimentação"],
  fuel: ["fuel", "gas", "combustível", "transport & fuel", "transport", "transportes"],
  transport: ["transport", "transport & fuel", "transportes"],
  entertainment: ["entertainment", "lazer"],
  subscriptions: ["subscriptions", "subscrições", "entertainment", "lazer"],
  clothing: ["clothing", "roupa", "shopping", "compras"],
  shopping: ["shopping", "compras"],
  income: ["income", "salary", "rendimentos"],
  housing: ["housing", "housing & bills", "casa e contas", "bills", "contas", "utilities"],
  utilities: ["utilities", "housing & bills", "casa e contas"],
  health: ["health", "saúde"],
  other: ["other", "outros"],
}

export function findCategory<T extends { name: string }>(categories: T[], kind: string): T | undefined {
  const wanted = kind.toLowerCase()
  for (const name of [wanted, ...(ALIASES[wanted] ?? [])]) {
    const match = categories.find((c) => c.name.toLowerCase() === name)
    if (match) return match
  }
}
