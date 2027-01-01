import { appVoice, type Voice } from "@/lib/voice"
/** The 08:30 notification, worded from the same figures the dashboard shows. */
export function morningOutlook(telemetry: any, symbol: string, timeZone: string, now: Date = new Date(), { t: tr, dec, locale }: Voice = appVoice()) {
  const date = new Intl.DateTimeFormat(locale.startsWith("pt") ? locale : "en-US", { weekday: "short", day: "numeric", month: "short", timeZone }).format(now)
  if (!telemetry || typeof telemetry.safeDailySpend !== "number") {
    return { title: tr("🌅 Morning Outlook · {0}", { "0": date }), body: tr("Open Veril to see today's figures."), safeDailySpend: null, projectedClose: null, fullDate: date }
  }
  const money = (n: number) => `${n < 0 ? "-" : ""}${telemetry.currency || symbol}${dec(Math.abs(n), 2)}`
  const projectedClose = Number(telemetry.projectedEndBalance) || 0
  return {
    title: tr("🌅 Morning Outlook · Day {0} of cycle · {1}", { "0": telemetry.daysElapsed, "1": date }),
    body: tr("Projected Close: {0} · Safe to spend: {1}/day", { "0": money(projectedClose), "1": money(telemetry.safeDailySpend) }),
    safeDailySpend: telemetry.safeDailySpend as number,
    projectedClose,
    fullDate: date,
  }
}
