/** The line shown right after a payment is captured. */
export function captureMessage(
  symbol: string,
  info: { safeDaily?: number | null; card?: { name: string; balance: number } | null },
): string | null {
  if (info.card) return `${info.card.name}: ${info.card.balance < 0 ? "-" : ""}${symbol}${Math.abs(info.card.balance).toFixed(2)} left.`
  if (typeof info.safeDaily !== "number") return null
  if (info.safeDaily <= 0) return "Nothing left to spend safely until payday."
  return `You can spend ${symbol}${(Math.round(info.safeDaily * 100) / 100).toFixed(2)} a day until payday.`
}
