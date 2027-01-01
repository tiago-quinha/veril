let pending = 0

/**
 * Runs `fn` once the browser has painted the current frame, so a CSS transition started now keeps
 * moving while `fn` recalculates. A newer call replaces one that has not run yet.
 */
export function afterPaint(fn: () => void) {
  if (pending) cancelAnimationFrame(pending)
  pending = requestAnimationFrame(() => {
    pending = requestAnimationFrame(() => {
      pending = 0
      fn()
    })
  })
}

export const CYCLE_PEEK_EVENT = "veril:cycle-peek"
