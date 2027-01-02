const LONGEST_WAIT_MS = 35_000

/** How long to wait before asking every model once more, or null when waiting would not help. */
export function retryWaitMs(errors: string[]): number | null {
  const waits = errors.flatMap((text) => {
    const seconds = text.match(/retry in (\d+(?:\.\d+)?)s/i)
    if (seconds) return [Math.round(Number(seconds[1]) * 1000) + 500]
    return /\b503\b/.test(text) ? [2000] : []
  })
  const first = Math.min(...waits)
  return first <= LONGEST_WAIT_MS ? first : null
}
