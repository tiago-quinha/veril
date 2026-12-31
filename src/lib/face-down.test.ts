import { describe, expect, it } from "vitest"
import { createFaceDownDetector } from "./face-down"

// gravity z as the phone reports it: +9.8 screen up, 0 upright, -9.8 screen down
const run = (samples: [number, number][]) => {
  const detect = createFaceDownDetector()
  return samples.filter(([z, t]) => detect(z, t)).length
}

describe("face-down gesture", () => {
  it("ignores normal holding, upright, and short jolts", () => {
    expect(run([[7, 0], [0, 500], [-3, 1000], [3, 1500]])).toBe(0)
    expect(run([[5, 0], [-9, 50], [-9, 150], [6, 200], [-9, 250], [5, 300]])).toBe(0)
  })

  it("fires once when the screen is turned down and held", () => {
    expect(run([[5, 0], [-8, 100], [-9, 500], [-9, 900], [-9, 3000]])).toBe(1)
  })

  it("fires again only after the phone was turned back up", () => {
    expect(run([[-9, 0], [-9, 400], [-4, 600], [-9, 700], [-9, 1200]])).toBe(1)
    expect(run([[-9, 0], [-9, 400], [2, 1000], [-9, 1500], [-9, 1900]])).toBe(2)
  })
})
