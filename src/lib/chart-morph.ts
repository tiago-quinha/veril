/**
 * Zero-dependency 120fps Lossless SVG Path Morphing & Curve Generator Engine.
 *
 * Architecture:
 * Rather than downsampling long series (like 400-day All-Time) to a coarse fixed
 * sample count (which blurs sharp vertices during animation and pops at t = 1),
 * `alignSeriesForMorph(from, to)` upsamples ONLY the shorter series along its exact
 * geometry while preserving 100% of its original vertices verbatim.
 *
 * Result:
 *  - Frame 0 (t = 0) is geometrically 100% identical to the outgoing curve (zero start pop).
 *  - Every intermediate frame morphs all full-resolution vertices at 120fps in the
 *    user's chosen geometry (`linear`, `stepAfter`, `monotone`, `natural`).
 *  - Final frame (t = 1) is geometrically 100% identical to the incoming curve (zero end pop).
 */

export interface ChartPoint {
  x: number
  y: number
}

export type CurveGeometry = "stepAfter" | "monotone" | "natural" | "linear"

/**
 * Expand a raw series into explicit 90-degree staircase vertices for `stepAfter`.
 */
export function expandStepAfter(points: ChartPoint[]): ChartPoint[] {
  if (!points || points.length < 2) return points ? [...points] : []
  const stepped: ChartPoint[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    stepped.push({ x: points[i].x, y: points[i - 1].y })
    stepped.push(points[i])
  }
  return stepped
}

/**
 * Prepare a raw series for a specific curve geometry (expands staircase vertices when stepAfter).
 */
export function prepareGeometryPoints(
  rawPoints: ChartPoint[],
  curve: CurveGeometry
): ChartPoint[] {
  if (!rawPoints || rawPoints.length === 0) return []
  if (curve === "stepAfter") return expandStepAfter(rawPoints)
  return rawPoints
}

/**
 * Upsample a polyline of `K` points to exactly `targetCount` (>= K) points
 * while preserving EVERY original vertex verbatim and placing extra points
 * collinearly along the segments proportional to segment length.
 *
 * Geometrically 100% identical to the original polyline (zero corner rounding!).
 */
export function upsamplePreservingVertices(
  points: ChartPoint[],
  targetCount: number
): ChartPoint[] {
  const k = points.length
  if (k === 0 || targetCount <= 0) return []
  if (k === 1) {
    return Array.from({ length: targetCount }, () => ({ x: points[0].x, y: points[0].y }))
  }
  if (k >= targetCount) return points

  const segCount = k - 1
  const extraNeeded = targetCount - k

  // Compute segment lengths to allocate extra collinear points proportionally
  const segLens = new Float64Array(segCount)
  let totalLen = 0
  for (let i = 0; i < segCount; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y)
    segLens[i] = len
    totalLen += len
  }

  // Allocate integer number of extra interior points per segment summing to `extraNeeded`
  const extras = new Int32Array(segCount)
  let allocated = 0
  const remainders: { idx: number; frac: number }[] = new Array(segCount)

  for (let i = 0; i < segCount; i++) {
    const exact = totalLen > 1e-6 ? (segLens[i] / totalLen) * extraNeeded : extraNeeded / segCount
    const whole = Math.floor(exact)
    extras[i] = whole
    allocated += whole
    remainders[i] = { idx: i, frac: exact - whole }
  }

  let left = extraNeeded - allocated
  if (left > 0) {
    remainders.sort((a, b) => b.frac - a.frac)
    for (let i = 0; i < left; i++) {
      extras[remainders[i % segCount].idx]++
    }
  }

  // Build exact vertex-preserving array of length `targetCount`
  const out: ChartPoint[] = new Array(targetCount)
  let w = 0
  for (let i = 0; i < segCount; i++) {
    const a = points[i]
    const b = points[i + 1]
    out[w++] = a
    const sub = extras[i]
    for (let j = 1; j <= sub; j++) {
      const f = j / (sub + 1)
      out[w++] = {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
      }
    }
  }
  out[w] = points[k - 1]
  return out
}

/**
 * Align two point arrays to an identical vertex count `N = Math.max(from.length, to.length)`
 * without downsampling either side.
 */
export function alignSeriesForMorph(
  from: ChartPoint[],
  to: ChartPoint[]
): { fromAligned: ChartPoint[]; toAligned: ChartPoint[] } {
  if (to.length === 0) return { fromAligned: [], toAligned: [] }
  if (from.length === 0) return { fromAligned: to, toAligned: to }
  if (from.length === to.length) return { fromAligned: from, toAligned: to }
  const n = Math.max(from.length, to.length)
  return {
    fromAligned: from.length < n ? upsamplePreservingVertices(from, n) : from,
    toAligned: to.length < n ? upsamplePreservingVertices(to, n) : to,
  }
}

/**
 * Linearly interpolate two equal-length point arrays at progress `t` in [0, 1].
 */
export function interpolatePoints(
  from: ChartPoint[],
  to: ChartPoint[],
  t: number
): ChartPoint[] {
  const n = Math.min(from.length, to.length)
  if (n === 0) return to
  const clamped = Math.max(0, Math.min(1, t))
  const out: ChartPoint[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const a = from[i]
    const b = to[i]
    out[i] = {
      x: a.x + (b.x - a.x) * clamped,
      y: a.y + (b.y - a.y) * clamped,
    }
  }
  return out
}

/**
 * Create a flat baseline series matching a target's exact X coordinates at `baselineY`
 * so newly appearing curves (like What-If or Projection) gracefully rise from the baseline.
 */
export function makeFlatBaseline(
  target: ChartPoint[],
  baselineY: number
): ChartPoint[] {
  return target.map((p) => ({ x: p.x, y: baselineY }))
}

/**
 * Fritsch-Carlson Monotone Cubic Hermite Spline SVG path generator.
 * Balanced smooth curve that NEVER overshoots local extrema.
 */
function buildMonotonePath(pts: ChartPoint[]): string {
  const n = pts.length
  if (n === 0) return ""
  if (n === 1) return `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`
  if (n === 2) {
    return `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}L${pts[1].x.toFixed(2)},${pts[1].y.toFixed(2)}`
  }

  const dx = new Float64Array(n - 1)
  const dy = new Float64Array(n - 1)
  const m = new Float64Array(n - 1)
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x
    dy[i] = pts[i + 1].y - pts[i].y
    m[i] = Math.abs(dx[i]) > 1e-6 ? dy[i] / dx[i] : 0
  }

  const tangents = new Float64Array(n)
  tangents[0] = m[0]
  tangents[n - 1] = m[n - 2]
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0
    } else {
      const common = dx[i - 1] + dx[i]
      if (common > 1e-6) {
        tangents[i] =
          (3 * common) /
          ((common + dx[i]) / m[i - 1] + (common + dx[i - 1]) / m[i])
      } else {
        tangents[i] = 0
      }
    }
  }

  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`
  for (let i = 0; i < n - 1; i++) {
    const segDx = dx[i]
    if (segDx <= 1e-6) {
      d += `L${pts[i + 1].x.toFixed(2)},${pts[i + 1].y.toFixed(2)}`
      continue
    }
    const c1x = pts[i].x + segDx / 3
    const c1y = pts[i].y + (tangents[i] * segDx) / 3
    const c2x = pts[i + 1].x - segDx / 3
    const c2y = pts[i + 1].y - (tangents[i + 1] * segDx) / 3
    d += `C${c1x.toFixed(2)},${c1y.toFixed(2)},${c2x.toFixed(2)},${c2y.toFixed(2)},${pts[i + 1].x.toFixed(2)},${pts[i + 1].y.toFixed(2)}`
  }
  return d
}

/**
 * Fluid organic Catmull-Rom cubic spline (matches Recharts "natural" curve feel).
 */
function buildNaturalPath(pts: ChartPoint[]): string {
  const n = pts.length
  if (n === 0) return ""
  if (n === 1) return `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`
  if (n === 2) {
    return `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}L${pts[1].x.toFixed(2)},${pts[1].y.toFixed(2)}`
  }

  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(n - 1, i + 2)]

    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6

    d += `C${c1x.toFixed(2)},${c1y.toFixed(2)},${c2x.toFixed(2)},${c2y.toFixed(2)},${p2.x.toFixed(2)},${p2.y.toFixed(2)}`
  }
  return d
}

/**
 * Sharp geometric polyline SVG path generator (used for linear and pre-expanded stepAfter).
 */
function buildLinearPath(pts: ChartPoint[]): string {
  if (!pts.length) return ""
  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`
  for (let i = 1; i < pts.length; i++) {
    d += `L${pts[i].x.toFixed(2)},${pts[i].y.toFixed(2)}`
  }
  return d
}

/**
 * Convert prepared vertices into SVG stroke path `d` and closed area fill path `areaD`.
 * Note: `stepAfter` points are already expanded into explicit staircase vertices by
 * `prepareGeometryPoints`, so both `linear` and `stepAfter` render with crisp `buildLinearPath`.
 */
export function buildLineAndAreaPaths(
  pts: ChartPoint[],
  bottomY: number,
  curve: CurveGeometry = "monotone"
): { lineD: string; areaD: string } {
  if (!pts || pts.length === 0) return { lineD: "", areaD: "" }
  let lineD: string
  if (curve === "linear" || curve === "stepAfter") {
    lineD = buildLinearPath(pts)
  } else if (curve === "natural") {
    lineD = buildNaturalPath(pts)
  } else {
    lineD = buildMonotonePath(pts)
  }
  const first = pts[0]
  const last = pts[pts.length - 1]
  const areaD = `${lineD}L${last.x.toFixed(2)},${bottomY.toFixed(2)}L${first.x.toFixed(2)},${bottomY.toFixed(2)}Z`
  return { lineD, areaD }
}

/**
 * Direct HTML5 Canvas 2D curve tracer — zero string allocations, zero DOM mutations.
 * Draws the exact same geometry (`linear`, `stepAfter`, `monotone`, `natural`) as the
 * SVG generators directly onto a 2D context for locked 120fps mobile rendering.
 */
export function traceCurveOnCanvas(
  ctx: CanvasRenderingContext2D,
  pts: ChartPoint[],
  curve: CurveGeometry = "monotone"
): void {
  const n = pts.length
  if (n === 0) return

  ctx.moveTo(pts[0].x, pts[0].y)
  if (n === 1) return

  if (n === 2 || curve === "linear" || curve === "stepAfter") {
    for (let i = 1; i < n; i++) {
      ctx.lineTo(pts[i].x, pts[i].y)
    }
    return
  }

  if (curve === "natural") {
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)]
      const p1 = pts[i]
      const p2 = pts[i + 1]
      const p3 = pts[Math.min(n - 1, i + 2)]

      const c1x = p1.x + (p2.x - p0.x) / 6
      const c1y = p1.y + (p2.y - p0.y) / 6
      const c2x = p2.x - (p3.x - p1.x) / 6
      const c2y = p2.y - (p3.y - p1.y) / 6
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2.x, p2.y)
    }
    return
  }

  // Fritsch-Carlson Monotone Cubic Hermite Spline
  const dx = new Float64Array(n - 1)
  const dy = new Float64Array(n - 1)
  const m = new Float64Array(n - 1)
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x
    dy[i] = pts[i + 1].y - pts[i].y
    m[i] = Math.abs(dx[i]) > 1e-6 ? dy[i] / dx[i] : 0
  }

  const tangents = new Float64Array(n)
  tangents[0] = m[0]
  tangents[n - 1] = m[n - 2]
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0
    } else {
      const common = dx[i - 1] + dx[i]
      if (common > 1e-6) {
        tangents[i] =
          (3 * common) /
          ((common + dx[i]) / m[i - 1] + (common + dx[i - 1]) / m[i])
      } else {
        tangents[i] = 0
      }
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const segDx = dx[i]
    if (segDx <= 1e-6) {
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y)
      continue
    }
    const c1x = pts[i].x + segDx / 3
    const c1y = pts[i].y + (tangents[i] * segDx) / 3
    const c2x = pts[i + 1].x - segDx / 3
    const c2y = pts[i + 1].y - (tangents[i + 1] * segDx) / 3
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, pts[i + 1].x, pts[i + 1].y)
  }
}
