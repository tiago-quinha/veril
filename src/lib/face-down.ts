// Fires when the screen is turned towards the floor and held there.
const DOWN = -6 // m/s², about 40 degrees past upright
const UP = 0 // must come back to at least upright before it can fire again
const HOLD_MS = 300

export function createFaceDownDetector() {
  let since: number | null = null
  let fired = false

  return (gravityZ: number, now: number): boolean => {
    if (gravityZ > UP) fired = false
    if (gravityZ > DOWN) {
      since = null
      return false
    }
    since ??= now
    if (fired || now - since < HOLD_MS) return false
    fired = true
    return true
  }
}
