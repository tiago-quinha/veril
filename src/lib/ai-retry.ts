/** How long to wait before asking every model again, or null when waiting would not help in the time left. */
export function retryWaitMs(errors: string[], timeLeftMs: number): number | null {
  const waits = errors.flatMap((text) => {
    const seconds = text.match(/retry in (\d+(?:\.\d+)?)s/i)
    if (seconds) return [Math.round(Number(seconds[1]) * 1000) + 500]
    // "retry in 7h7m": a daily limit
    if (/retry in/i.test(text)) return []
    return /\b(503|429)\b/.test(text) ? [4000] : []
  })
  const first = Math.min(...waits)
  return first <= timeLeftMs ? first : null
}
