"use client"

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react"
import { animate, motion, AnimatePresence } from "framer-motion"
import { cn } from "@/lib/utils"
import { useSystem } from "@/lib/SystemContext"
import {
  alignSeriesForMorph,
  buildLineAndAreaPaths,
  ChartPoint,
  interpolatePoints,
  makeFlatBaseline,
  prepareGeometryPoints,
} from "@/lib/chart-morph"
import { BLENDER_EASE } from "@/components/ui/collapsible-section"
import { t as tr, dec, getLocale } from "@/lib/i18n"

export const PORTFOLIO_LINE_COLORS = [
  "#ffffff",
  "#10b981",
  "#3b82f6",
  "#f59e0b",
  "#a855f7",
  "#ec4899",
  "#06b6d4",
  "#84cc16",
]

// Exact geometry constants matching PortfolioView's Ruler & Y-axis drag zoom math
const PAD_LEFT = 40
const PAD_RIGHT = 10
const PAD_TOP = 12
const PAD_BOTTOM = 24

interface PortfolioChartProps {
  data: any[]
  selectedChartMode: string
  assets: any[]
  yAxisDomain: [number, number] | number[]
  yAxisTicks: number[]
  yAxisTickFormatter: (val: number) => string
  xAxisTicks: string[]
  formatCurrency: (val: number) => string
  isTooltipDismissed: boolean
  isRulerActive: boolean
  isYDragging: boolean
  onClearDismiss?: () => void
}

export const PortfolioChart = React.memo(function PortfolioChart({
  data,
  selectedChartMode,
  assets,
  yAxisDomain,
  yAxisTicks,
  yAxisTickFormatter,
  xAxisTicks,
  formatCurrency,
  isTooltipDismissed,
  isRulerActive,
  isYDragging,
  onClearDismiss,
}: PortfolioChartProps) {
  const { chartCurve } = useSystem()
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 240 })
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)

  const lineRef = useRef<SVGPathElement | null>(null)
  const areaRef = useRef<SVGPathElement | null>(null)
  const livePtsRef = useRef<ChartPoint[]>([])
  const animRef = useRef<ReturnType<typeof animate> | null>(null)

  // Measure container via ResizeObserver
  useEffect(() => {
    const el = wrapperRef.current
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

  // Dismiss hover cleanly when parent dismisses tooltip or activates ruler
  useEffect(() => {
    if (isTooltipDismissed || isRulerActive) {
      setHoverIndex(null)
    }
  }, [isTooltipDismissed, isRulerActive])

  useEffect(() => {
    setHoverIndex((prev) => (prev != null && prev >= data.length ? null : prev))
  }, [data.length])

  const plotWidth = Math.max(1, size.width - PAD_LEFT - PAD_RIGHT)
  const plotHeight = Math.max(1, size.height - PAD_TOP - PAD_BOTTOM)
  const bottomY = PAD_TOP + plotHeight
  const yMin = Number(yAxisDomain[0]) || 0
  const yMax = Number(yAxisDomain[1]) || 100
  const ySpan = Math.max(0.001, yMax - yMin)

  const getX = useCallback(
    (idx: number) => {
      if (data.length <= 1) return PAD_LEFT + plotWidth / 2
      return PAD_LEFT + (idx / (data.length - 1)) * plotWidth
    },
    [data.length, plotWidth]
  )

  const getY = useCallback(
    (val: number) => {
      const norm = (val - yMin) / ySpan
      return bottomY - norm * plotHeight
    },
    [yMin, ySpan, bottomY, plotHeight]
  )

  const curve = chartCurve || "stepAfter"
  const isCompareMode = selectedChartMode === "compare"

  // Single-series exact geometry vertices (respecting leading nulls — zero synthetic interpolation)
  const targetPoints = useMemo(() => {
    if (isCompareMode || size.width <= 0 || !data || data.length === 0) return []
    const raw: ChartPoint[] = []
    for (let i = 0; i < data.length; i++) {
      const d = data[i]
      const v = d?.actualValuation ?? d?.valuation ?? d?.closingValuation
      if (v != null && !isNaN(Number(v))) {
        raw.push({ x: getX(i), y: getY(Number(v)) })
      }
    }
    return prepareGeometryPoints(raw, curve)
  }, [isCompareMode, size.width, data, getX, getY, curve])

  // Compare-mode paths per asset (strictly honoring acquisition date nulls)
  const comparePaths = useMemo(() => {
    if (!isCompareMode || size.width <= 0 || !data || data.length === 0) return []
    return assets.map((a, idx) => {
      const key = `asset_${a.id}`
      const raw: ChartPoint[] = []
      for (let i = 0; i < data.length; i++) {
        const v = data[i]?.[key]
        if (v != null && !isNaN(Number(v))) {
          raw.push({ x: getX(i), y: getY(Number(v)) })
        }
      }
      const prepared = prepareGeometryPoints(raw, curve)
      const { lineD } = buildLineAndAreaPaths(prepared, bottomY, curve)
      return {
        id: a.id,
        color: PORTFOLIO_LINE_COLORS[idx % PORTFOLIO_LINE_COLORS.length],
        d: lineD,
      }
    })
  }, [isCompareMode, size.width, data, assets, getX, getY, bottomY, curve])

  // Direct-DOM paint helper (zero React re-renders per frame)
  const paintPoints = useCallback(
    (pts: ChartPoint[]) => {
      if (pts.length > 0) {
        const { lineD, areaD } = buildLineAndAreaPaths(pts, bottomY, curve)
        lineRef.current?.setAttribute("d", lineD)
        areaRef.current?.setAttribute("d", areaD)
      } else {
        lineRef.current?.setAttribute("d", "")
        areaRef.current?.setAttribute("d", "")
      }
    },
    [bottomY, curve]
  )

  // Drive lossless 120fps Blender-grade SVG path morphing on single-series changes
  useEffect(() => {
    if (size.width <= 0 || isCompareMode) {
      if (isCompareMode) {
        animRef.current?.stop()
        lineRef.current?.setAttribute("d", "")
        areaRef.current?.setAttribute("d", "")
        livePtsRef.current = []
      }
      return
    }

    animRef.current?.stop()

    const prev = livePtsRef.current
    // Immediate 1:1 paint on first mount OR while user is live-dragging Y-axis zoom
    if (prev.length === 0 || isYDragging || targetPoints.length === 0) {
      livePtsRef.current = targetPoints
      paintPoints(targetPoints)
      return
    }

    const fromSource = prev.length >= 2 ? prev : makeFlatBaseline(targetPoints, bottomY)
    const { fromAligned, toAligned } = alignSeriesForMorph(fromSource, targetPoints)

    const controls = animate(0, 1, {
      duration: 0.72,
      ease: BLENDER_EASE,
      onUpdate: (t) => {
        const interp = interpolatePoints(fromAligned, toAligned, t)
        livePtsRef.current = interp
        paintPoints(interp)
      },
      onComplete: () => {
        livePtsRef.current = targetPoints
        paintPoints(targetPoints)
      },
    })

    animRef.current = controls
    return () => controls.stop()
  }, [targetPoints, size.width, isCompareMode, isYDragging, bottomY, paintPoints])

  // Map X tick labels to their exact index for crisp X-axis rendering
  const xTickItems = useMemo(() => {
    if (!data || data.length === 0 || !xAxisTicks || xAxisTicks.length === 0) return []
    const tickSet = new Set(xAxisTicks)
    const seen = new Set<string>()
    const items: { idx: number; label: string }[] = []
    for (let i = 0; i < data.length; i++) {
      const lbl = data[i]?.dateLabel
      if (lbl && tickSet.has(lbl) && !seen.has(lbl)) {
        seen.add(lbl)
        items.push({ idx: i, label: lbl })
      }
    }
    return items
  }, [data, xAxisTicks])

  // Pointer/touch scrubbing handlers (yields to Y-axis drag strip & active Ruler)
  const resolveIndex = useCallback(
    (clientX: number) => {
      if (!wrapperRef.current || !data || data.length === 0) return null
      const rect = wrapperRef.current.getBoundingClientRect()
      const relX = clientX - rect.left
      const ratio = Math.max(0, Math.min(1, (relX - PAD_LEFT) / Math.max(1, plotWidth)))
      if (data.length <= 1) return 0
      return Math.round(ratio * (data.length - 1))
    },
    [data, plotWidth]
  )

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isRulerActive || isYDragging) return
      if ((e.target as HTMLElement)?.closest?.("[data-zoom-strip='true']")) return
      const idx = resolveIndex(e.clientX)
      if (idx !== null) {
        if (isTooltipDismissed && onClearDismiss) onClearDismiss()
        setHoverIndex(idx)
      }
    },
    [isRulerActive, isYDragging, resolveIndex, isTooltipDismissed, onClearDismiss]
  )

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isRulerActive || isYDragging) return
      if ((e.target as HTMLElement)?.closest?.("[data-zoom-strip='true']")) return
      const idx = resolveIndex(e.clientX)
      if (idx !== null) {
        if (onClearDismiss) onClearDismiss()
        setHoverIndex(idx)
      }
    },
    [isRulerActive, isYDragging, resolveIndex, onClearDismiss]
  )

  const handlePointerLeave = useCallback(() => {
    setHoverIndex(null)
  }, [])

  // Active hover point details
  const activePoint = hoverIndex != null && !isTooltipDismissed && !isRulerActive ? data[hoverIndex] : null
  const activeX = hoverIndex != null ? getX(hoverIndex) : 0
  const activeMainVal = activePoint
    ? activePoint.closingValuation ?? activePoint.actualValuation ?? activePoint.valuation
    : null
  const activeY = activeMainVal != null && !isNaN(Number(activeMainVal)) ? getY(Number(activeMainVal)) : null
  const hasIntradayRange =
    activePoint &&
    selectedChartMode === "all" &&
    typeof activePoint.maxValuation === "number" &&
    typeof activePoint.minValuation === "number" &&
    activePoint.maxValuation > activePoint.minValuation

  const isRightHalf = size.width > 0 ? activeX > size.width / 2 : false

  // Tooltip header date/time formatting
  const activeDisplayLabel = useMemo(() => {
    if (!activePoint) return ""
    const lbl = activePoint.dateLabel || ""
    if (
      activePoint.date &&
      typeof lbl === "string" &&
      (lbl.includes(":") || lbl.toLowerCase() === "now" || activePoint.timestamp)
    ) {
      const d = new Date(activePoint.timestamp || activePoint.date)
      if (!isNaN(d.getTime())) {
        const dayStr = d
          .toLocaleDateString(getLocale(), { weekday: "short", day: "2-digit", month: "short" })
          .replace(/Sept/g, "Sep")
        const localTimeStr = d.toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" })
        return `${dayStr.toUpperCase()} · ${localTimeStr}`
      }
    }
    return lbl
  }, [activePoint])

  return (
    <div
      ref={wrapperRef}
      data-no-swipe="true"
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerLeave={handlePointerLeave}
      className="relative w-full h-full select-none"
    >
      {size.width > 0 && (
        <svg
          width={size.width}
          height={size.height}
          viewBox={`0 0 ${size.width} ${size.height}`}
          className="block w-full h-full overflow-visible"
        >
          <defs>
            <linearGradient id="portfolioNativeGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--foreground)" stopOpacity={0.16} />
              <stop offset="95%" stopColor="var(--foreground)" stopOpacity={0.0} />
            </linearGradient>
            <clipPath id="portfolioPlotClip">
              <rect x={PAD_LEFT} y={PAD_TOP - 4} width={plotWidth} height={plotHeight + 8} />
            </clipPath>
          </defs>

          {/* Horizontal dashed gridlines & dynamic integer Y-axis labels */}
          {yAxisTicks.map((tick, i) => {
            const ty = getY(tick)
            return (
              <g key={`ytick-${i}-${tick}`}>
                <line
                  x1={PAD_LEFT}
                  x2={size.width - PAD_RIGHT}
                  y1={ty}
                  y2={ty}
                  stroke="var(--border)"
                  strokeOpacity={0.55}
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                <text
                  x={PAD_LEFT - 6}
                  y={ty + 3}
                  textAnchor="end"
                  style={{
                    fontSize: "9px",
                    fontFamily: "var(--font-geist-sans)",
                    fill: "#86868B",
                  }}
                >
                  {yAxisTickFormatter(tick)}
                </text>
              </g>
            )
          })}

          {/* X-axis tick labels */}
          {xTickItems.map((item, idx) => {
            const tx = getX(item.idx)
            const isFirst = idx === 0
            const isLast = idx === xTickItems.length - 1
            return (
              <text
                key={`xtick-${item.idx}-${item.label}`}
                x={tx}
                y={size.height - 5}
                textAnchor={isFirst ? "start" : isLast ? "end" : "middle"}
                style={{
                  fontSize: "9px",
                  fontFamily: "var(--font-geist-sans)",
                  fill: "#86868B",
                }}
              >
                {tr(item.label)}
              </text>
            )
          })}

          {/* Clipped Plot Series */}
          <g clipPath="url(#portfolioPlotClip)">
            {!isCompareMode ? (
              <>
                <path
                  ref={areaRef}
                  fill="url(#portfolioNativeGradient)"
                  stroke="none"
                />
                <path
                  ref={lineRef}
                  fill="none"
                  stroke="var(--foreground)"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            ) : (
              comparePaths.map((p) =>
                p.d ? (
                  <path
                    key={`cmp-${p.id}`}
                    d={p.d}
                    fill="none"
                    stroke={p.color}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : null
              )
            )}
          </g>

          {/* Scrubbing Hairline & Active Dots */}
          {activePoint && (
            <g className="pointer-events-none">
              <line
                x1={activeX}
                x2={activeX}
                y1={PAD_TOP}
                y2={bottomY}
                stroke="var(--border)"
                strokeWidth={1}
              />

              {!isCompareMode && hasIntradayRange && (
                <>
                  <circle
                    cx={activeX}
                    cy={getY(activePoint.maxValuation)}
                    r={4.5}
                    fill="#10b981"
                    stroke="#09090b"
                    strokeWidth={2}
                  />
                  <circle
                    cx={activeX}
                    cy={getY(activePoint.minValuation)}
                    r={4.5}
                    fill="#f43f5e"
                    stroke="#09090b"
                    strokeWidth={2}
                  />
                </>
              )}

              {!isCompareMode && activeY != null && (
                <circle
                  cx={activeX}
                  cy={activeY}
                  r={5}
                  fill="var(--foreground)"
                  stroke="#09090b"
                  strokeWidth={2}
                />
              )}

              {isCompareMode &&
                assets.map((a, idx) => {
                  const val = activePoint[`asset_${a.id}`]
                  if (val == null || isNaN(Number(val))) return null
                  return (
                    <circle
                      key={`cmp-dot-${a.id}`}
                      cx={activeX}
                      cy={getY(Number(val))}
                      r={4}
                      fill={PORTFOLIO_LINE_COLORS[idx % PORTFOLIO_LINE_COLORS.length]}
                      stroke="#09090b"
                      strokeWidth={1.8}
                    />
                  )
                })}
            </g>
          )}
        </svg>
      )}

      {/* Floating Machined Obsidian Scrubbing HUD */}
      <AnimatePresence>
        {activePoint && (
          <motion.div
            key="portfolio-hud"
            initial={{ opacity: 0, scale: 0.95, y: -3 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -3 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className={cn(
              "absolute top-2.5 z-40 pointer-events-none select-none rounded-[10px]",
              isRightHalf ? "left-12 sm:left-14" : "right-2.5 sm:right-3.5",
              isCompareMode ? "w-[155px] sm:w-[175px]" : "w-[142px] sm:w-[158px]",
              "bg-popover/92 dark:bg-[#101015]/92 backdrop-blur-xl border border-border dark:border-white/[0.12] shadow-[0_12px_32px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] p-2.5 font-mono text-[8px] sm:text-[8.5px] space-y-1.5 overflow-hidden"
            )}
          >
            {isCompareMode ? (
              <>
                <p className="font-bold border-b border-border dark:border-white/[0.08] pb-1 uppercase tracking-wider text-muted-foreground">
                  {activeDisplayLabel}{tr(" · HOLDINGS")}</p>
                <div className="space-y-1">
                  {assets.map((a, idx) => {
                    const val = activePoint[`asset_${a.id}`]
                    if (val == null) return null
                    const color = PORTFOLIO_LINE_COLORS[idx % PORTFOLIO_LINE_COLORS.length]
                    return (
                      <div key={a.id} className="flex items-center justify-between gap-2 text-[8.5px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                          <span className="font-bold uppercase text-foreground truncate">
                            {a.symbol?.toUpperCase() || a.asset_name}
                          </span>
                        </div>
                        <span className="font-mono font-bold text-foreground shrink-0">
                          {formatCurrency(val)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="border-b border-border dark:border-white/[0.08] pb-1 space-y-0.5">
                  <div className="text-[7.5px] sm:text-[8px] uppercase tracking-wider text-muted-foreground font-semibold truncate">
                    {activeDisplayLabel}
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-foreground font-mono tracking-tight tabular-nums">
                    {activeMainVal != null ? formatCurrency(activeMainVal) : "—"}
                  </div>
                </div>

                {hasIntradayRange && (
                  <div className="border-b border-border dark:border-white/[0.06] pb-1 space-y-0.5 text-[7.5px] sm:text-[8px]">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground uppercase">{tr("High:")}</span>
                      <span className="text-emerald-400 font-semibold">{formatCurrency(activePoint.maxValuation)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground uppercase">{tr("Low:")}</span>
                      <span className="text-rose-400 font-semibold">{formatCurrency(activePoint.minValuation)}</span>
                    </div>
                  </div>
                )}

                {activePoint.dayReturn != null && (
                  <div className="border-b border-border dark:border-white/[0.06] pb-1 space-y-0.5">
                    <div className="text-muted-foreground text-[7.5px] uppercase tracking-wider">{tr("Day Return")}</div>
                    <div
                      className={cn(
                        "font-bold font-mono text-[8.5px] sm:text-[9px]",
                        activePoint.dayReturn >= 0 ? "text-emerald-400" : "text-rose-400"
                      )}
                    >
                      {activePoint.dayReturn >= 0 ? "+" : ""}
                      {formatCurrency(activePoint.dayReturn)}
                      {activePoint.dayReturnPct != null && !isNaN(activePoint.dayReturnPct) && (
                        <span className="text-[7.5px] font-normal ml-0.5">
                          ({activePoint.dayReturnPct >= 0 ? "+" : ""}
                          {dec(activePoint.dayReturnPct, 1)}%)
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {activePoint.gainLoss != null && (
                  <div className="border-b border-border dark:border-white/[0.06] pb-1 space-y-0.5">
                    <div className="text-muted-foreground text-[7.5px] uppercase tracking-wider">{tr("Total Return")}</div>
                    <div
                      className={cn(
                        "font-bold font-mono text-[8.5px] sm:text-[9px]",
                        activePoint.gainLoss >= 0 ? "text-emerald-400" : "text-rose-400"
                      )}
                    >
                      {activePoint.gainLoss >= 0 ? "+" : ""}
                      {formatCurrency(activePoint.gainLoss)}
                      {activePoint.invested > 0 && (
                        <span className="text-[7.5px] font-normal ml-0.5">
                          ({activePoint.gainLoss >= 0 ? "+" : ""}
                          {dec(((activePoint.gainLoss / activePoint.invested) * 100), 1)}%)
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {activePoint.invested > 0 && (
                  <div className="flex items-center justify-between text-[7.5px] sm:text-[8px] text-muted-foreground/80 pt-0.5">
                    <span className="uppercase">{tr("Cost:")}</span>
                    <span className="font-mono font-medium text-foreground/85">{formatCurrency(activePoint.invested)}</span>
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
})
