import ptPT from "@/locales/pt-PT.json"

/** The app is Portuguese first; English is what the code is written in. */
export const DEFAULT_LOCALE = "pt-PT"

let current = DEFAULT_LOCALE

export function getLocale() {
  return current
}

/** Accounts were created with "en-US" and demos with "en" before there was anything to choose, so it means nothing was chosen. */
export function resolveLocale(saved: string | null | undefined) {
  return !saved || saved === "en-US" || saved === "en" ? DEFAULT_LOCALE : saved
}

export function setLocale(locale: string | null | undefined) {
  current = resolveLocale(locale)
}

type Vars = Record<string, unknown>

export function translate(locale: string, text: string, vars?: Vars, dictionary: Record<string, string> = ptPT) {
  if (typeof text !== "string") return text
  const key = text.trim()
  const found = locale.startsWith("pt") ? dictionary[key] : undefined
  const out = found === undefined ? text : text.replace(key, () => found)
  if (!vars) return out
  return out.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name] ?? "") : all))
}

/** The sentence in the person's language. Call it while rendering, not at module load. */
export function t(text: string, vars?: Vars): string
export function t<T>(text: T, vars?: Vars): T
export function t(text: string, vars?: Vars) {
  return translate(current, text, vars)
}

const MONTHS_PT: Record<string, string> = { Feb: "Fev", Apr: "Abr", May: "Mai", Aug: "Ago", Sep: "Set", Oct: "Out", Dec: "Dez" }

/** Cycle labels keep English month names because the charts parse them; translate only what is shown. */
export function cycleText(label: string) {
  // Without a salary yet, the cycle is the calendar month
  const month = current.startsWith("pt") && label.match(/^Monthly: ([A-Z][a-z]+) (\d{4})$/)
  if (month) {
    const name = new Date(`${month[1]} 1, ${month[2]}`).toLocaleDateString("pt-PT", { month: "long" })
    return `${name[0].toUpperCase()}${name.slice(1)} ${month[2]}`
  }
  const text = label.replace("Cycle: ", "").replace(/\bPresent$/, () => t("Present"))
  return current.startsWith("pt") ? text.replace(/\b(Feb|Apr|May|Aug|Sep|Oct|Dec)\b/g, (m) => MONTHS_PT[m]) : text
}

/** A number as people read it here: decimal comma in Portuguese. Only for the screen, never for data that gets parsed again. */
export function dec(value: number, digits = 2) {
  return value.toLocaleString(getLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })
}
