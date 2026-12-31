// The cron runs once a day at a fixed UTC time, so local time moves by an hour
// with daylight saving. A window (not one exact hour) keeps the push arriving.
export function isUserInMorningWindow(timezone: string, now = new Date()): boolean {
  let hour = now.getUTCHours()
  try {
    hour = parseInt(new Intl.DateTimeFormat("en-US", { timeZone: timezone || "UTC", hour: "numeric", hour12: false }).format(now), 10)
  } catch {
    // unknown timezone: use UTC
  }
  return hour >= 7 && hour <= 9
}
