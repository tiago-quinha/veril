import { t as tr } from "@/lib/i18n"
/** The line shown right after a payment is captured. */
export function captureMessage(
  symbol: string,
  info: { safeDaily?: number | null; card?: { name: string; balance: number } | null },
): string | null {
  if (info.card) return tr("{0}: {1}{2}{3} left.", { "0": info.card.name, "1": info.card.balance < 0 ? "-" : "", "2": symbol, "3": Math.abs(info.card.balance).toFixed(2) })
  if (typeof info.safeDaily !== "number") return null
  if (info.safeDaily <= 0) return tr("Nothing left to spend safely until payday.")
  return tr("You can spend {0}{1} a day until payday.", { "0": symbol, "1": (Math.round(info.safeDaily * 100) / 100).toFixed(2) })
}
