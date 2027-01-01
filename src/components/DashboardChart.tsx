"use client"

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react"
import { animate, motion, AnimatePresence } from "framer-motion"
import { cn } from "@/lib/utils"
import { useSystem } from "@/lib/SystemContext"
import {
  alignSeriesForMorph,
  ChartPoint,
  interpolatePoints,
  makeFlatBaseline,
  prepareGeometryPoints,
  traceCurveOnCanvas,
} from "@/lib/chart-morph"
import { BLENDER_EASE } from "@/components/ui/collapsible-section"
import { t as tr, dec } from "@/lib/i18n"

interface DashboardChartProps {
  hybridData: any[]
  activeTab: "burn" | "liquidity"
  onDayClick?: (dateStr: string) => void
  isPro?: boolean
  targetMonthlyIncome?: number
  targetMonthlySpend?: number
  simulatedImpulse?: number
  simulatedRisk?: "safe" | "tight" | "danger"
}

interface SeriesSnapshot {
  actual: ChartPoint[]
  proj: ChartPoint[]
  opt: ChartPoint[]
  pess: ChartPoint[]
  sim: ChartPoint[]
}

interface BillDot {
  key: string
  x: number
  y: number
}

const PAD_TOP = 14
const PAD_BOTTOM = 26
const PAD_RIGHT = 14

function parseColorToRgb(raw: string, fallback: [number, number, number]): [number, number, number] {
  if (!raw) return fallback
  const trimmed = raw.trim()
  const rgbMatch = trimmed.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i)
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])]
  }
  if (trimmed.startsWith("#")) {
    const hex = trimmed.slice(1)
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ]
    }
    if (hex.length >= 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ]
    }
  }
  return fallback
}

export const DashboardChart = React.memo(function DashboardChart({
  hybridData,
  activeTab,
  onDayClick,
  isPro,
  targetMonthlyIncome = 2500,
  targetMonthlySpend = 1500,
  simulatedImpulse = 0,
  simulatedRisk = "tight",
}: DashboardChartProps) {
  const { currencySymbol, chartCurve, isPrivacyMode } = useSystem()
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const themeColorsRef = useRef<{ fg: [number, number, number]; bg: string }>({
    fg: [244, 244, 245],
    bg: "#09090b",
  })
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 240 })
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null)
  const didDragRef = useRef(false)

  // Track exact live mid-flight vertices for interruptible 120fps Canvas morphing
  const livePtsRef = useRef<SeriesSnapshot>({
    actual: [],
    proj: [],
    opt: [],
    pess: [],
    sim: [],
  })
  const animControlsRef = useRef<ReturnType<typeof animate> | null>(null)

  // Resolve CSS theme colors on mount AND live whenever light/dark class toggles on <html>
  const [themeTick, setThemeTick] = useState(0)
  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof window === "undefined") return
    const syncColors = () => {
      const isDark = document.documentElement.classList.contains("dark")
      const styles = window.getComputedStyle(el)
      const fgRaw = styles.color || (isDark ? "#fafafa" : "#18181b")
      const bgRaw = window.getComputedStyle(document.body).backgroundColor || (isDark ? "#09090b" : "#fafafa")
      themeColorsRef.current = {
        fg: parseColorToRgb(fgRaw, isDark ? [250, 250, 250] : [24, 24, 27]),
        bg: bgRaw,
      }
      setThemeTick((t) => t + 1)
    }
    syncColors()
    const mo = new MutationObserver(syncColors)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => mo.disconnect()
  }, [size.width])

  // Measure container cleanly via ResizeObserver
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setSize((prev) =>
          Math.abs(prev.width - rect.width) > 1 || Math.abs(prev.height - rect.height) > 1
            ? { width: Math.round(rect.width), height: Math.round(rect.height) }
            : prev
        )
      }
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const isMobile = size.width > 0 ? size.width < 640 : true
  const padLeft = isMobile ? 42 : 48

  // Inject What-If simulated trajectory when active
  const chartData = useMemo(() => {
    if (!hybridData || hybridData.length === 0) return []
    if (!simulatedImpulse || simulatedImpulse <= 0) return hybridData
    let foundTodayIdx = -1
    for (let i = 0; i < hybridData.length - 1; i++) {
      if (hybridData[i]?.actualBalance != null && hybridData[i + 1]?.actualBalance == null) {
        foundTodayIdx = i
        break
      }
    }
    if (foundTodayIdx < 0) return hybridData
    return hybridData.map((d, idx) => {
      if (idx < foundTodayIdx) return d
      const baseBal = d.projectionBalance ?? d.actualBalance
      const baseSpend = d.projectionSpend ?? d.actualSpend
      return {
        ...d,
        simBalance:
          idx === foundTodayIdx
            ? baseBal
            : baseBal != null
            ? parseFloat((Number(baseBal) - simulatedImpulse).toFixed(2))
            : null,
        simSpend:
          idx === foundTodayIdx
            ? baseSpend
            : baseSpend != null
            ? parseFloat((Number(baseSpend) + simulatedImpulse).toFixed(2))
            : null,
      }
    })
  }, [hybridData, simulatedImpulse])

  // Clear hover if dataset length changes drastically
  useEffect(() => {
    setHoverIndex((prev) => (prev != null && prev >= chartData.length ? null : prev))
  }, [chartData.length])

  // Dynamic clean Y-axis ticks (exact multiples of 10, ~5 ticks)
  const { yAxisDomain, yAxisTicks } = useMemo(() => {
    const vals: number[] = []
    if (chartData && chartData.length > 0) {
      chartData.forEach((d: any) => {
        if (activeTab === "liquidity") {
          if (d.actualBalance != null && !isNaN(d.actualBalance)) vals.push(Number(d.actualBalance))
          if (d.projectionBalance != null && !isNaN(d.projectionBalance)) vals.push(Number(d.projectionBalance))
          if (d.optimisticBalance != null && !isNaN(d.optimisticBalance)) vals.push(Number(d.optimisticBalance))
          if (d.pessimisticBalance != null && !isNaN(d.pessimisticBalance)) vals.push(Number(d.pessimisticBalance))
          if (d.simBalance != null && !isNaN(d.simBalance)) vals.push(Number(d.simBalance))
        } else {
          if (d.actualSpend != null && !isNaN(d.actualSpend)) vals.push(Number(d.actualSpend))
          if (d.projectionSpend != null && !isNaN(d.projectionSpend)) vals.push(Number(d.projectionSpend))
          if (d.optimisticSpend != null && !isNaN(d.optimisticSpend)) vals.push(Number(d.optimisticSpend))
          if (d.pessimisticSpend != null && !isNaN(d.pessimisticSpend)) vals.push(Number(d.pessimisticSpend))
          if (d.simSpend != null && !isNaN(d.simSpend)) vals.push(Number(d.simSpend))
        }
      })
    }

    const CLEAN_STEPS = [
      10, 20, 30, 40, 50, 100, 150, 200, 250, 300, 400, 500, 600, 750, 800,
      1000, 1200, 1500, 2000, 2500, 3000, 4000, 5000, 10000, 20000, 50000,
    ]

    if (vals.length === 0) {
      const expectedBaseline = activeTab === "liquidity" ? targetMonthlyIncome || 2500 : targetMonthlySpend || 1500
      const rawStep = expectedBaseline / 4
      const step = CLEAN_STEPS.find((s) => s >= rawStep) || 500
      const high = Math.ceil(expectedBaseline / step) * step
      const ticks: number[] = []
      for (let t = 0; t <= high; t += step) {
        ticks.push(Math.round(t / 10) * 10)
      }
      return { yAxisDomain: [0, high] as [number, number], yAxisTicks: ticks }
    }

    const min = Math.min(...vals)
    const max = Math.max(...vals)
    const spread = Math.max(1, max - min)

    const rawStep = spread / 4
    let step = CLEAN_STEPS.find((s) => s >= rawStep) || Math.ceil(rawStep / 1000) * 1000

    let low: number
    if (activeTab === "burn" || (min >= 0 && min <= step * 0.2)) {
      low = 0
    } else {
      low = Math.floor(min / step) * step
      if (min >= 0 && low < 0) low = 0
    }

    let high = Math.ceil(max / step) * step
    if (high === low || (high - low) / step < 3) {
      high = low + step * 4
    }

    while ((high - low) / step > 5) {
      const currentIdx = CLEAN_STEPS.indexOf(step)
      if (currentIdx !== -1 && currentIdx < CLEAN_STEPS.length - 1) {
        step = CLEAN_STEPS[currentIdx + 1]
      } else {
        step += 1000
      }
      low = activeTab === "burn" || (min >= 0 && min <= step * 0.2) ? 0 : Math.floor(min / step) * step
      if (min >= 0 && low < 0) low = 0
      high = Math.ceil(max / step) * step
    }

    const ticks: number[] = []
    for (let t = low; t <= high + step / 2; t += step) {
      ticks.push(Math.round(t / 10) * 10)
    }

    return {
      yAxisDomain: [ticks[0], ticks[ticks.length - 1]] as [number, number],
      yAxisTicks: ticks,
    }
  }, [chartData, activeTab, targetMonthlyIncome, targetMonthlySpend])

  // X-axis tick indices (first + 2/3 middle + last)
  const xTickIndices = useMemo(() => {
    const n = chartData.length
    if (n === 0) return []
    if (n <= 4) return chartData.map((_, i) => i)
    const numMiddle = isMobile ? 2 : 3
    const step = (n - 1) / (numMiddle + 1)
    const indices = [0]
    for (let k = 1; k <= numMiddle; k++) {
      const idx = Math.round(k * step)
      if (idx > 0 && idx < n - 1 && !indices.includes(idx)) {
        indices.push(idx)
      }
    }
    indices.push(n - 1)
    return indices
  }, [chartData, isMobile])

  // Coordinate mapping helpers
  const plotWidth = Math.max(1, size.width - padLeft - PAD_RIGHT)
  const plotHeight = Math.max(1, size.height - PAD_TOP - PAD_BOTTOM)
  const bottomY = PAD_TOP + plotHeight
  const [yMin, yMax] = yAxisDomain
  const ySpan = Math.max(1, yMax - yMin)

  const getX = useCallback(
    (idx: number) => {
      if (chartData.length <= 1) return padLeft
      return padLeft + (idx / (chartData.length - 1)) * plotWidth
    },
    [chartData.length, padLeft, plotWidth]
  )

  const getY = useCallback(
    (val: number) => {
      const clamped = Math.max(yMin - ySpan * 0.15, Math.min(yMax + ySpan * 0.15, val))
      const norm = (clamped - yMin) / ySpan
      return bottomY - norm * plotHeight
    },
    [yMin, yMax, ySpan, bottomY, plotHeight]
  )

  // Compute exact full-resolution geometry vertices for all 5 series + scheduled bill dots
  const { targets, billDots, hasProj, hasOpt, hasPess, hasSim } = useMemo(() => {
    if (size.width <= 0 || chartData.length === 0) {
      const empty: SeriesSnapshot = { actual: [], proj: [], opt: [], pess: [], sim: [] }
      return {
        targets: empty,
        billDots: [] as { key: string; x: number; y: number }[],
        hasProj: false,
        hasOpt: false,
        hasPess: false,
        hasSim: false,
      }
    }

    const rawActual: ChartPoint[] = []
    const rawProj: ChartPoint[] = []
    const rawOpt: ChartPoint[] = []
    const rawPess: ChartPoint[] = []
    const rawSim: ChartPoint[] = []
    const dots: { key: string; x: number; y: number }[] = []

    const keyActual = activeTab === "liquidity" ? "actualBalance" : "actualSpend"
    const keyProj = activeTab === "liquidity" ? "projectionBalance" : "projectionSpend"
    const keyOpt = activeTab === "liquidity" ? "optimisticBalance" : "optimisticSpend"
    const keyPess = activeTab === "liquidity" ? "pessimisticBalance" : "pessimisticSpend"
    const keySim = activeTab === "liquidity" ? "simBalance" : "simSpend"

    for (let i = 0; i < chartData.length; i++) {
      const d = chartData[i]
      const x = getX(i)
      if (d[keyActual] != null && !isNaN(Number(d[keyActual]))) {
        rawActual.push({ x, y: getY(Number(d[keyActual])) })
      }
      if (d[keyProj] != null && !isNaN(Number(d[keyProj]))) {
        const y = getY(Number(d[keyProj]))
        rawProj.push({ x, y })
        if (d.scheduledBills && d.scheduledBills.length > 0) {
          dots.push({ key: d.date || `bill-${i}`, x, y })
        }
      }
      if (isPro && d[keyOpt] != null && !isNaN(Number(d[keyOpt]))) {
        rawOpt.push({ x, y: getY(Number(d[keyOpt])) })
      }
      if (isPro && d[keyPess] != null && !isNaN(Number(d[keyPess]))) {
        rawPess.push({ x, y: getY(Number(d[keyPess])) })
      }
      if (simulatedImpulse > 0 && d[keySim] != null && !isNaN(Number(d[keySim]))) {
        rawSim.push({ x, y: getY(Number(d[keySim])) })
      }
    }

    const curve = chartCurve || "stepAfter"

    // Min-max preserving bucket decimation for dense All-Time series (>110 pts):
    // Keeps 100% of visual peaks/valleys on 420px mobile screens while cutting 120fps SVG
    // morph vertex count & Skia OpenGL path tessellation by ~10-18x!
    const decimate = (pts: ChartPoint[], maxPoints: number): ChartPoint[] => {
      if (pts.length <= maxPoints) return pts
      const buckets = Math.max(2, Math.floor((maxPoints - 2) / 2))
      const bucketSize = (pts.length - 2) / buckets
      const out: ChartPoint[] = [pts[0]]
      for (let b = 0; b < buckets; b++) {
        const start = 1 + Math.floor(b * bucketSize)
        const end = Math.min(pts.length - 1, 1 + Math.floor((b + 1) * bucketSize))
        if (start >= end) continue
        let minIdx = start
        let maxIdx = start
        for (let j = start + 1; j < end; j++) {
          if (pts[j].y < pts[minIdx].y) minIdx = j
          if (pts[j].y > pts[maxIdx].y) maxIdx = j
        }
        if (minIdx === maxIdx) {
          out.push(pts[minIdx])
        } else if (minIdx < maxIdx) {
          out.push(pts[minIdx], pts[maxIdx])
        } else {
          out.push(pts[maxIdx], pts[minIdx])
        }
      }
      out.push(pts[pts.length - 1])
      return out
    }

    const maxVisualPts = isMobile ? 96 : 160

    return {
      targets: {
        actual: prepareGeometryPoints(decimate(rawActual, maxVisualPts), curve),
        proj: prepareGeometryPoints(decimate(rawProj, maxVisualPts), curve),
        opt: prepareGeometryPoints(decimate(rawOpt, maxVisualPts), curve),
        pess: prepareGeometryPoints(decimate(rawPess, maxVisualPts), curve),
        sim: prepareGeometryPoints(decimate(rawSim, maxVisualPts), curve),
      },
      billDots: dots,
      hasProj: rawProj.length >= 2,
      hasOpt: rawOpt.length >= 2,
      hasPess: rawPess.length >= 2,
      hasSim: rawSim.length >= 2,
    }
  }, [chartData, activeTab, isPro, simulatedImpulse, size.width, getX, getY, chartCurve, isMobile])

  // Helper to paint a snapshot straight to the HiDPI HTML5 <canvas> 2D context (<0.5ms/frame, zero DOM mutations)
  const paintSnapshot = useCallback(
    (snap: SeriesSnapshot, dots: BillDot[], dotAlpha = 1) => {
      const canvas = canvasRef.current
      if (!canvas || size.width <= 0 || size.height <= 0) return

      const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2.5)
      const targetW = Math.round(size.width * dpr)
      const targetH = Math.round(size.height * dpr)
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
      }

      const ctx = canvas.getContext("2d")
      if (!ctx) return

      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size.width, size.height)

      const curve = chartCurve || "stepAfter"
      const [fr, fg, fb] = themeColorsRef.current.fg
      const bgColor = themeColorsRef.current.bg

      const drawAreaAndLine = (
        pts: ChartPoint[],
        strokeStyle: string,
        lineWidth: number,
        dash: number[],
        fillStops?: [number, string][]
      ) => {
        if (pts.length === 0) return
        if (fillStops && pts.length >= 2) {
          ctx.beginPath()
          traceCurveOnCanvas(ctx, pts, curve)
          ctx.lineTo(pts[pts.length - 1].x, bottomY)
          ctx.lineTo(pts[0].x, bottomY)
          ctx.closePath()
          const grad = ctx.createLinearGradient(0, PAD_TOP, 0, bottomY)
          for (const [offset, color] of fillStops) {
            grad.addColorStop(offset, color)
          }
          ctx.fillStyle = grad
          ctx.fill()
        }

        ctx.beginPath()
        traceCurveOnCanvas(ctx, pts, curve)
        ctx.strokeStyle = strokeStyle
        ctx.lineWidth = lineWidth
        ctx.lineCap = "round"
        ctx.lineJoin = "round"
        ctx.setLineDash(dash)
        ctx.stroke()
        ctx.setLineDash([])
      }

      // 1. PRO Optimistic & Pessimistic Envelope Bands
      if (snap.opt.length >= 2) {
        drawAreaAndLine(snap.opt, `rgba(${fr},${fg},${fb},0.22)`, 1, [2, 3])
      }
      if (snap.pess.length >= 2) {
        drawAreaAndLine(snap.pess, `rgba(${fr},${fg},${fb},0.22)`, 1, [2, 3])
      }

      // 2. Projection Area & Dashed Curve
      if (snap.proj.length >= 2) {
        drawAreaAndLine(
          snap.proj,
          `rgba(${fr},${fg},${fb},0.55)`,
          1.5,
          [4, 4],
          [
            [0, `rgba(${fr},${fg},${fb},0.07)`],
            [1, `rgba(${fr},${fg},${fb},0.0)`],
          ]
        )
      }

      // 3. What-If Simulated Impulse Curve (Dynamic Risk Color: Emerald -> Amber -> Rose)
      if (snap.sim.length >= 2) {
        const simStroke =
          simulatedRisk === "safe"
            ? "#10b981"
            : simulatedRisk === "danger"
            ? "#f43f5e"
            : "#f59e0b"
        const simFillTop =
          simulatedRisk === "safe"
            ? "rgba(16,185,129,0.16)"
            : simulatedRisk === "danger"
            ? "rgba(244,63,94,0.18)"
            : "rgba(245,158,11,0.15)"
        const simFillBot =
          simulatedRisk === "safe"
            ? "rgba(16,185,129,0.0)"
            : simulatedRisk === "danger"
            ? "rgba(244,63,94,0.0)"
            : "rgba(245,158,11,0.0)"
        drawAreaAndLine(
          snap.sim,
          simStroke,
          2,
          [6, 3],
          [
            [0, simFillTop],
            [1, simFillBot],
          ]
        )
      }

      // 4. Active Solid Actual Area & Curve
      if (snap.actual.length >= 1) {
        drawAreaAndLine(
          snap.actual,
          `rgb(${fr},${fg},${fb})`,
          2,
          [],
          [
            [0, `rgba(${fr},${fg},${fb},0.16)`],
            [1, `rgba(${fr},${fg},${fb},0.0)`],
          ]
        )
      }

      // 5. Rose Scheduled Bill Dots directly on Canvas (zero Framer Motion SVG nodes)
      if (dots.length > 0 && dotAlpha > 0.02) {
        ctx.globalAlpha = dotAlpha
        for (let i = 0; i < dots.length; i++) {
          const d = dots[i]
          ctx.beginPath()
          ctx.arc(d.x, d.y, 6.5, 0, Math.PI * 2)
          ctx.fillStyle = "rgba(244,63,94,0.22)"
          ctx.fill()

          ctx.beginPath()
          ctx.arc(d.x, d.y, 3.2, 0, Math.PI * 2)
          ctx.fillStyle = "#f43f5e"
          ctx.fill()
          ctx.lineWidth = 1.5
          ctx.strokeStyle = bgColor
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }

      ctx.restore()
    },
    [bottomY, chartCurve, size.width, size.height, simulatedRisk]
  )

  // Drive 120fps lossless interruptible Canvas 2D morph whenever target series change
  useEffect(() => {
    if (size.width <= 0) return

    animControlsRef.current?.stop()

    const prev = livePtsRef.current
    const isFirstPaint = prev.actual.length === 0 && prev.proj.length === 0

    // On very first mount, draw exact user-selected geometry immediately with zero flash
    if (isFirstPaint) {
      livePtsRef.current = {
        actual: targets.actual,
        proj: targets.proj,
        opt: targets.opt,
        pess: targets.pess,
        sim: targets.sim,
      }
      paintSnapshot(targets, billDots, 1)
      return
    }

    // Shape-key morphing (Robinhood / Blender blendshape feel):
    // When switching Cycle -> All-Time (where prev.actual was short/partial & prev.proj spanned the chart),
    // morph `actual` smoothly from the full visible curve (prev.proj) instead of sweeping from the left edge.
    const prevActualSpan =
      prev.actual.length >= 2
        ? Math.abs(prev.actual[prev.actual.length - 1].x - prev.actual[0].x)
        : 0
    const isExpandingToFullWidth =
      targets.proj.length === 0 &&
      prev.proj.length >= 2 &&
      prevActualSpan < plotWidth * 0.45

    const rawFromActual = isExpandingToFullWidth
      ? prev.proj
      : prev.actual.length >= 2
      ? prev.actual
      : targets.actual.length > 0
      ? makeFlatBaseline(targets.actual, bottomY)
      : []

    // Conversely, when switching All-Time -> Cycle, morph `proj` directly out of the All-Time curve!
    const rawFromProj =
      prev.proj.length >= 2
        ? prev.proj
        : targets.proj.length > 0
        ? prev.actual.length >= 2
          ? prev.actual
          : makeFlatBaseline(targets.proj, bottomY)
        : []
    const rawFromOpt =
      prev.opt.length >= 2
        ? prev.opt
        : targets.opt.length > 0
        ? targets.proj.length >= 2
          ? targets.proj
          : makeFlatBaseline(targets.opt, bottomY)
        : []
    const rawFromPess =
      prev.pess.length >= 2
        ? prev.pess
        : targets.pess.length > 0
        ? targets.proj.length >= 2
          ? targets.proj
          : makeFlatBaseline(targets.pess, bottomY)
        : []
    // What-If curve bends right out of the live projection curve!
    const rawFromSim =
      prev.sim.length >= 2
        ? prev.sim
        : targets.sim.length > 0
        ? prev.proj.length >= 2
          ? prev.proj
          : targets.proj.length >= 2
          ? targets.proj
          : makeFlatBaseline(targets.sim, bottomY)
        : []

    // Losslessly align vertex counts by upsampling ONLY the shorter side while preserving 100% of original vertices
    const actualPair = alignSeriesForMorph(rawFromActual, targets.actual)
    const projPair = alignSeriesForMorph(rawFromProj, targets.proj)
    const optPair = alignSeriesForMorph(rawFromOpt, targets.opt)
    const pessPair = alignSeriesForMorph(rawFromPess, targets.pess)
    const simPair = alignSeriesForMorph(rawFromSim, targets.sim)

    const controls = animate(0, 1, {
      duration: 0.42,
      ease: BLENDER_EASE,
      onUpdate: (t) => {
        const nextSnap: SeriesSnapshot = {
          actual:
            actualPair.toAligned.length > 0
              ? interpolatePoints(actualPair.fromAligned, actualPair.toAligned, t)
              : [],
          proj:
            projPair.toAligned.length > 0
              ? interpolatePoints(projPair.fromAligned, projPair.toAligned, t)
              : [],
          opt:
            optPair.toAligned.length > 0
              ? interpolatePoints(optPair.fromAligned, optPair.toAligned, t)
              : [],
          pess:
            pessPair.toAligned.length > 0
              ? interpolatePoints(pessPair.fromAligned, pessPair.toAligned, t)
              : [],
          sim:
            simPair.toAligned.length > 0
              ? interpolatePoints(simPair.fromAligned, simPair.toAligned, t)
              : [],
        }
        livePtsRef.current = nextSnap
        // Fade scheduled bill dots cleanly in during final 35% of morph
        const dotAlpha = t > 0.65 ? (t - 0.65) / 0.35 : 0
        paintSnapshot(nextSnap, billDots, dotAlpha)
      },
      onComplete: () => {
        livePtsRef.current = {
          actual: targets.actual,
          proj: targets.proj,
          opt: targets.opt,
          pess: targets.pess,
          sim: targets.sim,
        }
        paintSnapshot(targets, billDots, 1)
      },
    })

    animControlsRef.current = controls
    return () => controls.stop()
  }, [targets, billDots, size.width, plotWidth, bottomY, paintSnapshot])

  // Repaint Canvas immediately when theme switches Light <-> Dark
  useEffect(() => {
    if (size.width <= 0 || themeTick === 0) return
    paintSnapshot(livePtsRef.current, billDots, 1)
  }, [themeTick, size.width, billDots, paintSnapshot])

  // Pointer / Touch scrubbing interaction
  const resolveIndexFromClientX = useCallback(
    (clientX: number) => {
      const el = containerRef.current
      if (!el || chartData.length === 0) return null
      const rect = el.getBoundingClientRect()
      const relX = clientX - rect.left - padLeft
      const ratio = Math.max(0, Math.min(1, relX / Math.max(1, plotWidth)))
      const idx = Math.round(ratio * (chartData.length - 1))
      return Math.max(0, Math.min(chartData.length - 1, idx))
    },
    [chartData.length, padLeft, plotWidth]
  )

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (pointerDownPosRef.current) {
        const dist = Math.hypot(
          e.clientX - pointerDownPosRef.current.x,
          e.clientY - pointerDownPosRef.current.y
        )
        if (dist > 7) didDragRef.current = true
      }
      const idx = resolveIndexFromClientX(e.clientX)
      if (idx !== null) setHoverIndex(idx)
    },
    [resolveIndexFromClientX]
  )

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY }
      didDragRef.current = false
      const idx = resolveIndexFromClientX(e.clientX)
      if (idx !== null) setHoverIndex(idx)
    },
    [resolveIndexFromClientX]
  )

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const wasTap = !didDragRef.current
      pointerDownPosRef.current = null
      if (wasTap && onDayClick) {
        const idx = resolveIndexFromClientX(e.clientX)
        if (idx !== null && chartData[idx]?.date) {
          onDayClick(chartData[idx].date)
        }
      }
    },
    [onDayClick, resolveIndexFromClientX, chartData]
  )

  const activeDatum = hoverIndex != null ? chartData[hoverIndex] : null
  const activeCursorX = hoverIndex != null ? getX(hoverIndex) : null
  const activeValueY = useMemo(() => {
    if (!activeDatum) return null
    const val =
      activeTab === "liquidity"
        ? activeDatum.actualBalance ?? activeDatum.projectionBalance
        : activeDatum.actualSpend ?? activeDatum.projectionSpend
    if (val == null || isNaN(Number(val))) return null
    return getY(Number(val))
  }, [activeDatum, activeTab, getY])

  const isRightHalf = activeCursorX != null && size.width > 0 ? activeCursorX > size.width * 0.5 : false

  return (
    <div
      ref={containerRef}
      data-no-swipe="true"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        pointerDownPosRef.current = null
        setHoverIndex(null)
      }}
      onPointerCancel={() => {
        pointerDownPosRef.current = null
        setHoverIndex(null)
      }}
      className="relative h-[240px] md:h-[320px] w-full mt-0 cursor-crosshair select-none outline-none touch-pan-y"
    >
      {size.width > 0 && (
        <>
          {/* Static Lightweight SVG Layer: Gridlines, Axis Labels, and Scrubbing Hairline */}
          <svg
            width={size.width}
            height={size.height}
            viewBox={`0 0 ${size.width} ${size.height}`}
            className="block w-full h-full overflow-visible"
          >
            {/* Horizontal Gridlines & Y-Axis Labels */}
            <g className="pointer-events-none">
              {yAxisTicks.map((tickVal) => {
                const y = getY(tickVal)
                return (
                  <g key={`y-${tickVal}`}>
                    <line
                      x1={padLeft}
                      x2={size.width - PAD_RIGHT}
                      y1={y}
                      y2={y}
                      stroke="var(--border)"
                      strokeOpacity={0.65}
                      strokeDasharray="2 4"
                      strokeWidth={1}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3}
                      textAnchor="end"
                      fill="#86868B"
                      style={{ fontSize: "9px", fontFamily: "var(--font-geist-mono)" }}
                    >
                      {isPrivacyMode ? "••••" : `${currencySymbol}${Math.round(tickVal)}`}
                    </text>
                  </g>
                )
              })}
            </g>

            {/* X-Axis Labels */}
            <g className="pointer-events-none">
              {xTickIndices.map((idx, posIdx) => {
                const d = chartData[idx]
                if (!d?.dateLabel) return null
                const x = getX(idx)
                const anchor =
                  posIdx === 0 ? "start" : posIdx === xTickIndices.length - 1 ? "end" : "middle"
                return (
                  <text
                    key={`x-${posIdx}-${d.dateLabel}`}
                    x={x}
                    y={size.height - 4}
                    textAnchor={anchor}
                    fill="#86868B"
                    style={{ fontSize: "9px", fontFamily: "var(--font-geist-mono)" }}
                  >
                    {d.dateLabel}
                  </text>
                )
              })}
            </g>

            {/* Scrubbing Hairline & Live Vertex Dot */}
            {activeCursorX != null && (
              <g className="pointer-events-none">
                <line
                  x1={activeCursorX}
                  x2={activeCursorX}
                  y1={PAD_TOP}
                  y2={bottomY}
                  stroke="var(--foreground)"
                  strokeOpacity={0.28}
                  strokeWidth={1}
                />
                {activeValueY != null && (
                  <>
                    <circle
                      cx={activeCursorX}
                      cy={activeValueY}
                      r={7}
                      fill="var(--foreground)"
                      fillOpacity={0.14}
                    />
                    <circle
                      cx={activeCursorX}
                      cy={activeValueY}
                      r={3.5}
                      fill="var(--foreground)"
                      stroke="var(--background)"
                      strokeWidth={1.5}
                    />
                  </>
                )}
              </g>
            )}
          </svg>

          {/* HiDPI HTML5 Canvas 2D Layer: 120fps Zero-DOM-Mutation Curves, Gradients & Scheduled Bill Dots */}
          <canvas
            ref={canvasRef}
            style={{ width: size.width, height: size.height }}
            className="absolute inset-0 pointer-events-none block"
          />
        </>
      )}

      {/* Floating Obsidian Glass HUD Tooltip */}
      <AnimatePresence>
        {activeDatum && (
          <motion.div
            key="chart-hud-tooltip"
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className={cn(
              "absolute top-2.5 z-50 pointer-events-none select-none",
              isRightHalf ? "left-2.5 sm:left-3.5" : "right-2.5 sm:right-3.5",
              "w-[176px] sm:w-[196px] bg-popover/95 dark:bg-[#121216]/95 md:backdrop-blur-md border border-border dark:border-white/[0.12] rounded-[10px] shadow-xl dark:shadow-[0_12px_32px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.07)] p-2.5 sm:p-3 font-mono text-[8.5px] sm:text-[9px] space-y-1.5 sm:space-y-2 overflow-hidden"
            )}
          >
            <p className="font-bold border-b border-border dark:border-white/[0.08] pb-1 uppercase tracking-wider text-muted-foreground">
              {activeDatum.dateLabel}
            </p>
            <div className="space-y-1">
              <p className="flex justify-between items-center gap-2 uppercase">
                <span>{tr("Position:")}</span>
                <span className="font-bold text-foreground shrink-0 whitespace-nowrap num-tabular">
                  {currencySymbol}
                  {((activeDatum.actualBalance ?? activeDatum.projectionBalance) != null ? dec((activeDatum.actualBalance ?? activeDatum.projectionBalance), 2) : undefined)}
                </span>
              </p>
              {activeDatum.actualSpend !== null && activeDatum.actualSpend !== undefined && (
                <p className="flex justify-between items-center gap-2 opacity-65 uppercase">
                  <span>{tr("Burn:")}</span>
                  <span className="shrink-0 whitespace-nowrap num-tabular">
                    {currencySymbol}
                    {dec(Number(activeDatum.actualSpend), 2)}
                  </span>
                </p>
              )}
              {isPro && activeDatum.actualBalance === null && (
                <>
                  <p className="flex justify-between items-center gap-2 opacity-45 uppercase text-[8px]">
                    <span>{tr("Scenario Max:")}</span>
                    <span className="shrink-0 whitespace-nowrap num-tabular">
                      {currencySymbol}
                      {((activeTab === "liquidity"
                        ? activeDatum.optimisticBalance
                        : activeDatum.pessimisticSpend
                      ) != null ? dec((activeTab === "liquidity"
                        ? activeDatum.optimisticBalance
                        : activeDatum.pessimisticSpend
                      ), 2) : undefined)}
                    </span>
                  </p>
                  <p className="flex justify-between items-center gap-2 opacity-45 uppercase text-[8px]">
                    <span>{tr("Scenario Min:")}</span>
                    <span className="shrink-0 whitespace-nowrap num-tabular">
                      {currencySymbol}
                      {((activeTab === "liquidity"
                        ? activeDatum.pessimisticBalance
                        : activeDatum.optimisticSpend
                      ) != null ? dec((activeTab === "liquidity"
                        ? activeDatum.pessimisticBalance
                        : activeDatum.optimisticSpend
                      ), 2) : undefined)}
                    </span>
                  </p>
                </>
              )}
              {activeDatum.scheduledBills && activeDatum.scheduledBills.length > 0 && (
                <div className="border-t border-border dark:border-white/[0.08] pt-1.5 space-y-1">
                  {activeDatum.scheduledBills.length === 1 ? (
                    <div className="flex justify-between items-center gap-2 text-[8.5px] uppercase">
                      <span className="text-muted-foreground font-bold truncate max-w-[95px] sm:max-w-[110px]">
                        {activeDatum.scheduledBills[0].merchant}
                      </span>
                      <span className="text-rose-500 font-semibold shrink-0 whitespace-nowrap num-tabular">
                        -{currencySymbol}
                        {dec(Number(activeDatum.scheduledBills[0].amount), 2)}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between items-center gap-2 text-[8px] uppercase tracking-wider text-muted-foreground font-bold">
                        <span>{tr("Scheduled (")}{activeDatum.scheduledBills.length}):</span>
                        <span className="text-rose-500 font-semibold shrink-0 whitespace-nowrap num-tabular">
                          -{currencySymbol}
                          {dec(activeDatum.scheduledBills.reduce((sum: number, b: any) => sum + (Number(b.amount) || 0), 0))}
                        </span>
                      </div>
                      <div className="space-y-0.5">
                        {activeDatum.scheduledBills.map((bill: any, idx: number) => (
                          <p
                            key={idx}
                            className="flex justify-between items-center gap-2 opacity-75 uppercase text-[8.5px]"
                          >
                            <span className="truncate max-w-[95px] sm:max-w-[110px]">
                              {bill.merchant}
                            </span>
                            <span className="font-semibold text-rose-500 shrink-0 whitespace-nowrap num-tabular">
                              -{currencySymbol}
                              {dec(Number(bill.amount), 2)}
                            </span>
                          </p>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
              {activeDatum.simBalance != null && (
                <p className="flex justify-between items-center gap-2 uppercase text-amber-400">
                  <span>{tr("What-If:")}</span>
                  <span className="font-bold shrink-0 whitespace-nowrap num-tabular">
                    {currencySymbol}
                    {((activeTab === "liquidity"
                      ? activeDatum.simBalance
                      : activeDatum.simSpend
                    ) != null ? dec((activeTab === "liquidity"
                      ? activeDatum.simBalance
                      : activeDatum.simSpend
                    ), 2) : undefined)}
                  </span>
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
})
