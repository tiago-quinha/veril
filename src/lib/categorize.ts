import { findCategory } from "./default-categories"

/** One place that decides the category of a merchant: the person's rules first, then what is widely known. */

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

/** The most specific rule wins, so "Uber Eats" is not taken by "Uber". */
export function matchRule<T extends { keyword: string }>(merchant: string, rules: T[] | null | undefined): T | undefined {
  const name = plain(merchant)
  return (rules ?? [])
    .filter((rule) => rule.keyword?.trim() && name.includes(plain(rule.keyword.trim())))
    .sort((a, b) => b.keyword.length - a.keyword.length)[0]
}

const KNOWN: Record<string, string[]> = {
  food: ["pingo doce", "continente", "lidl", "aldi", "mercadona", "auchan", "intermarche", "minipreco", "supermercado", "mercearia", "spar", "celeiro", "carrefour", "tesco", "supermarket", "grocery"],
  dining: ["uber eats", "uber *eats", "bolt food", "glovo", "mcdonald", "burger king", "kfc", "h3", "telepizza", "domino", "starbucks", "restaurante", "pastelaria", "padaria", "cafetaria", "pizzaria", "churrasqueira", "restaurant", "cafe"],
  fuel: ["galp", "repsol", "bp", "prio", "cepsa", "combustivel", "gasolina", "gasoleo"],
  transport: ["uber", "bolt", "via verde", "viva viagem", "carris", "metropolitano", "metro de lisboa", "metro do porto", "comboios de portugal", "cp comboios", "flixbus", "rede expressos", "taxi", "brisa"],
  housing: ["edp", "endesa", "iberdrola", "goldenergy", "aguas", "vodafone", "meo", "nowo", "digi", "renda", "condominio"],
  subscriptions: ["netflix", "spotify", "disney", "hbo", "icloud", "apple.com/bill", "youtube premium", "google one", "chatgpt", "openai", "claude", "prime video", "fitness hut", "ginasio"],
  clothing: ["zara", "primark", "mango", "pull&bear", "pull and bear", "bershka", "stradivarius", "h&m", "c&a"],
  shopping: ["amazon", "worten", "fnac", "ikea", "leroy merlin", "decathlon", "radio popular", "temu", "shein", "aliexpress"],
  entertainment: ["steam", "playstation", "nintendo", "cinema", "ticketline", "nos cinemas"],
  health: ["farmacia", "hospital", "clinica", "lusiadas", "pharmacy"],
}

const PATTERNS = Object.entries(KNOWN)
  .flatMap(([kind, words]) => words.map((word) => ({
    kind,
    word,
    // Whole words only: "bp" is a petrol station, not part of another name
    test: new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${/^[a-z0-9&]{1,5}$/.test(word) ? "(?![a-z0-9])" : ""}`),
  })))
  .sort((a, b) => b.word.length - a.word.length)

export function guessCategory<T extends { name: string }>(merchant: string, categories: T[]): T | undefined {
  const name = plain(merchant)
  const hit = PATTERNS.find((p) => p.test.test(name))
  return hit && findCategory(categories, hit.kind)
}

const SALARY_WORDS = ["ordenado", "vencimento", "salario", "salary", "payroll"]

/** Money in that starts a new cycle. An amount alone never says so: friends send money too. */
export function isSalary(merchant: string, amount: number, keyword: string | null | undefined): boolean {
  if (!(amount > 0)) return false
  const name = plain(merchant)
  return [plain(keyword ?? "").trim(), ...SALARY_WORDS].some((word) => word && name.includes(word))
}
