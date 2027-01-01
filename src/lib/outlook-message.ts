/** The 08:30 notification, worded from the same figures the dashboard shows. */
export function morningOutlook(telemetry: any, symbol: string, timeZone: string, now: Date = new Date()) {
  const date = new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short", timeZone }).format(now)
  if (!telemetry || typeof telemetry.safeDailySpend !== "number") {
    return { title: `🌅 Morning Outlook · ${date}`, body: "Open Veril to see today's figures.", safeDailySpend: null, projectedClose: null, fullDate: date }
  }
  const money = (n: number) => `${n < 0 ? "-" : ""}${telemetry.currency || symbol}${Math.abs(n).toFixed(2)}`
  const projectedClose = Number(telemetry.projectedEndBalance) || 0
  return {
    title: `🌅 Morning Outlook · Day ${telemetry.daysElapsed} of cycle · ${date}`,
    body: `Projected Close: ${money(projectedClose)} · Safe to spend: ${money(telemetry.safeDailySpend)}/day`,
    safeDailySpend: telemetry.safeDailySpend as number,
    projectedClose,
    fullDate: date,
  }
}
