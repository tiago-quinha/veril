// Auto-save for Veril AI memories.
// The memory endpoint rewrites the whole journal on every request, so writes are
// sent one at a time to stop a slower request from overwriting a newer one.

export function expiryFromOption(option: string, customDays: string, now = Date.now()): string | null {
  const MINUTE = 60_000
  const DAY = 24 * 60 * MINUTE
  const spans: Record<string, number> = {
    "15mins": 15 * MINUTE,
    "1hour": 60 * MINUTE,
    "1day": DAY,
    "3days": 3 * DAY,
    "1week": 7 * DAY,
    "14days": 14 * DAY,
    "30days": 30 * DAY,
    "90days": 90 * DAY,
    "1year": 365 * DAY,
  }
  if (option === "permanent") return null
  const span = option === "custom" ? (parseInt(customDays) || 7) * DAY : spans[option]
  return new Date(now + span).toISOString()
}

export function createSaveQueue() {
  let tail: Promise<unknown> = Promise.resolve()
  return function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const result = tail.then(job)
    tail = result.catch(() => {})
    return result
  }
}
