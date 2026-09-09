"use client"

import React from "react"
import { ResponsiveContainer, XAxis, YAxis, Tooltip, Area, AreaChart, CartesianGrid } from "recharts"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import { useSystem } from "@/lib/SystemContext"

interface DashboardChartProps {
  hybridData: any[]
  activeTab: 'burn' | 'liquidity'
  onDayClick?: (dateStr: string) => void
  isPro?: boolean
  targetMonthlyIncome?: number
  targetMonthlySpend?: number
}

export function DashboardChart({ 
  hybridData, 
  activeTab, 
  onDayClick, 
  isPro,
  targetMonthlyIncome = 2500,
  targetMonthlySpend = 1500
}: DashboardChartProps) {
  const { currencySymbol } = useSystem()
  // Safe detection of screen width on client side
  const [isMobile, setIsMobile] = React.useState(false)

  React.useEffect(() => {
    setIsMobile(window.innerWidth < 768)
    const handleResize = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [])

  const dynamicTicks = React.useMemo(() => {
    if (!hybridData || hybridData.length === 0) return []
    const n = hybridData.length
    if (n <= 4) {
      return hybridData.map(d => d.dateLabel)
    }

    // Always include first day (index 0) and last day (index n - 1)
    // Plus at least 2 in the middle (2 on mobile, 3 on desktop)
    const numMiddle = isMobile ? 2 : 3
    const step = (n - 1) / (numMiddle + 1)

    const tickIndices = [0]
    for (let k = 1; k <= numMiddle; k++) {
      const idx = Math.round(k * step)
      if (idx > 0 && idx < n - 1 && !tickIndices.includes(idx)) {
        tickIndices.push(idx)
      }
    }
    tickIndices.push(n - 1)

    return tickIndices.map(idx => hybridData[idx]?.dateLabel).filter(Boolean)
  }, [hybridData, isMobile])

  // Dynamic Y-Axis calculation based on activeTab, hybridData, expected income, and expected spend
  // All tick increments and values MUST be exact multiples of 10, end on 0, and target ~5 ticks.
  const { yAxisDomain, yAxisTicks } = React.useMemo(() => {
    const vals: number[] = []
    if (hybridData && hybridData.length > 0) {
      hybridData.forEach((d: any) => {
        if (activeTab === 'liquidity') {
          if (d.actualBalance != null && !isNaN(d.actualBalance)) vals.push(Number(d.actualBalance))
          if (d.projectionBalance != null && !isNaN(d.projectionBalance)) vals.push(Number(d.projectionBalance))
          if (d.optimisticBalance != null && !isNaN(d.optimisticBalance)) vals.push(Number(d.optimisticBalance))
          if (d.pessimisticBalance != null && !isNaN(d.pessimisticBalance)) vals.push(Number(d.pessimisticBalance))
        } else {
          if (d.actualSpend != null && !isNaN(d.actualSpend)) vals.push(Number(d.actualSpend))
          if (d.projectionSpend != null && !isNaN(d.projectionSpend)) vals.push(Number(d.projectionSpend))
          if (d.optimisticSpend != null && !isNaN(d.optimisticSpend)) vals.push(Number(d.optimisticSpend))
          if (d.pessimisticSpend != null && !isNaN(d.pessimisticSpend)) vals.push(Number(d.pessimisticSpend))
        }
      })
    }

    const CLEAN_STEPS = [10, 20, 30, 40, 50, 100, 150, 200, 250, 300, 400, 500, 600, 750, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000, 5000, 10000, 20000, 50000]

    // Baseline fallback if no transactions or projection points exist yet
    if (vals.length === 0) {
      const expectedBaseline = activeTab === 'liquidity' ? (targetMonthlyIncome || 2500) : (targetMonthlySpend || 1500)
      const rawStep = expectedBaseline / 4
      const step = CLEAN_STEPS.find(s => s >= rawStep) || 500
      const high = Math.ceil(expectedBaseline / step) * step
      const ticks: number[] = []
      for (let t = 0; t <= high; t += step) {
        ticks.push(Math.round(t / 10) * 10)
      }
      return {
        yAxisDomain: [0, high],
        yAxisTicks: ticks
      }
    }

    const min = Math.min(...vals)
    const max = Math.max(...vals)
    const spread = Math.max(1, max - min)

    // Target ~4 intervals (5 ticks) across the active data spread
    const rawStep = spread / 4
    let step = CLEAN_STEPS.find(s => s >= rawStep) || Math.ceil(rawStep / 1000) * 1000

    let low: number
    if (activeTab === 'burn' || (min >= 0 && min <= step * 0.2)) {
      low = 0
    } else {
      low = Math.floor(min / step) * step
      if (min >= 0 && low < 0) low = 0
    }

    let high = Math.ceil(max / step) * step

    // Ensure at least 3-4 intervals (4-5 ticks)
    if (high === low) {
      high = low + step * 4
    } else if ((high - low) / step < 3) {
      high = low + step * 4
    }

    // Keep tick count cleanly around ~5 ticks (max 6)
    while ((high - low) / step > 5) {
      const currentIdx = CLEAN_STEPS.indexOf(step)
      if (currentIdx !== -1 && currentIdx < CLEAN_STEPS.length - 1) {
        step = CLEAN_STEPS[currentIdx + 1]
        low = activeTab === 'burn' || (min >= 0 && min <= step * 0.2) ? 0 : Math.floor(min / step) * step
        if (min >= 0 && low < 0) low = 0
        high = Math.ceil(max / step) * step
      } else {
        step += 1000
        low = activeTab === 'burn' || (min >= 0 && min <= step * 0.2) ? 0 : Math.floor(min / step) * step
        if (min >= 0 && low < 0) low = 0
        high = Math.ceil(max / step) * step
      }
    }

    const ticks: number[] = []
    for (let t = low; t <= high + (step / 2); t += step) {
      ticks.push(Math.round(t / 10) * 10)
    }

    return {
      yAxisDomain: [ticks[0], ticks[ticks.length - 1]],
      yAxisTicks: ticks
    }
  }, [hybridData, activeTab, isPro, targetMonthlyIncome, targetMonthlySpend, isMobile])

  return (
    <div className="h-[280px] md:h-[320px] w-full mt-4 md:mt-0 cursor-pointer select-none outline-none focus:outline-none [&_.recharts-surface]:outline-none [&_.recharts-wrapper]:outline-none" data-no-swipe="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart 
          data={hybridData} 
          margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
          onClick={(state: any) => {
            if (state && onDayClick) {
              let dateStr = ""
              if (state.activePayload && state.activePayload.length) {
                dateStr = state.activePayload[0].payload?.date
              } else if (state.activeTooltipIndex !== undefined && state.activeTooltipIndex >= 0) {
                const clickedData = hybridData[state.activeTooltipIndex]
                if (clickedData) {
                  dateStr = clickedData.date
                }
              }
              if (dateStr) {
                onDayClick(dateStr)
              }
            }
          }}
        >
          <defs>
            <linearGradient id="activeGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--foreground)" stopOpacity={0.15}/>
              <stop offset="95%" stopColor="var(--foreground)" stopOpacity={0.0}/>
            </linearGradient>
            <linearGradient id="projectionGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--foreground)" stopOpacity={0.06}/>
              <stop offset="95%" stopColor="var(--foreground)" stopOpacity={0.0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
          <XAxis 
            dataKey="dateLabel" 
            ticks={dynamicTicks}
            interval={0}
            axisLine={false} 
            tickLine={false} 
            style={{ fontSize: '9px', fontFamily: 'var(--font-geist-mono)', fill: '#86868B' }} 
            dy={10} 
          />
          <YAxis 
            axisLine={false} 
            tickLine={false} 
            domain={yAxisDomain}
            ticks={yAxisTicks}
            allowDataOverflow={true}
            style={{ fontSize: '9px', fontFamily: 'var(--font-geist-mono)', fill: '#86868B' }} 
            tickFormatter={(val) => `${currencySymbol}${Math.round(val)}`} 
          />
          <Tooltip 
            content={({ active, payload, label, coordinate, viewBox }: any) => {
              if (active && payload && payload.length) {
                const data = payload[0].payload
                const chartWidth = viewBox?.width || 360
                const isRightHalf = coordinate?.x != null ? coordinate.x > chartWidth / 2 : false

                return (
                  <div className="relative w-full h-full pointer-events-none">
                    <motion.div
                      layout
                      initial={{ opacity: 0, scale: 0.94, y: -4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.94, y: -4 }}
                      transition={{
                        layout: { type: "spring", stiffness: 320, damping: 28, mass: 0.65 },
                        opacity: { duration: 0.15 },
                        scale: { duration: 0.15 },
                      }}
                      className={cn(
                        "absolute top-2.5 z-50 pointer-events-none select-none",
                        isRightHalf ? "left-2.5 sm:left-3.5" : "right-2.5 sm:right-3.5",
                        "w-[170px] sm:w-[190px] bg-card/90 backdrop-blur-xl border border-border/80 ledger-border shadow-[0_12px_32px_rgba(0,0,0,0.5)] p-2.5 sm:p-3 font-mono text-[8.5px] sm:text-[9px] space-y-1.5 sm:space-y-2 overflow-hidden"
                      )}
                    >
                      <div className="absolute inset-0 bg-gradient-to-b from-white/[0.03] to-transparent pointer-events-none" />

                      <p className="font-bold border-b border-border/70 pb-1 uppercase tracking-wider text-muted-foreground relative z-10">{label}</p>
                      <div className="space-y-1 relative z-10">
                        <p className="flex justify-between items-center gap-2 uppercase">
                          <span>Position:</span> 
                          <span className="font-bold text-foreground shrink-0 whitespace-nowrap">{currencySymbol}{(data.actualBalance ?? data.projectionBalance)?.toFixed(2)}</span>
                        </p>
                        {data.actualSpend !== null && (
                          <p className="flex justify-between items-center gap-2 opacity-60 uppercase">
                            <span>Burn:</span> 
                            <span className="shrink-0 whitespace-nowrap">{currencySymbol}{data.actualSpend.toFixed(2)}</span>
                          </p>
                        )}
                        {isPro && data.actualBalance === null && (
                          <>
                            <p className="flex justify-between items-center gap-2 opacity-45 uppercase text-[8px]">
                              <span>Scenario Max:</span> 
                              <span className="shrink-0 whitespace-nowrap">{currencySymbol}{(activeTab === 'liquidity' ? data.optimisticBalance : data.pessimisticSpend)?.toFixed(2)}</span>
                            </p>
                            <p className="flex justify-between items-center gap-2 opacity-45 uppercase text-[8px]">
                              <span>Scenario Min:</span> 
                              <span className="shrink-0 whitespace-nowrap">{currencySymbol}{(activeTab === 'liquidity' ? data.pessimisticBalance : data.optimisticSpend)?.toFixed(2)}</span>
                            </p>
                          </>
                        )}
                        {data.scheduledBills && data.scheduledBills.length > 0 && (
                          <div className="border-t border-border/40 pt-1.5 space-y-1">
                            {data.scheduledBills.length === 1 ? (
                              <div className="flex justify-between items-center gap-2 text-[8.5px] uppercase">
                                <span className="text-muted-foreground font-bold truncate max-w-[95px] sm:max-w-[110px]">
                                  {data.scheduledBills[0].merchant}
                                </span>
                                <span className="text-rose-500 font-semibold shrink-0 whitespace-nowrap">
                                  -{currencySymbol}{Number(data.scheduledBills[0].amount).toFixed(2)}
                                </span>
                              </div>
                            ) : (
                              <>
                                <div className="flex justify-between items-center gap-2 text-[8px] uppercase tracking-wider text-muted-foreground font-bold">
                                  <span>Scheduled ({data.scheduledBills.length}):</span>
                                  <span className="text-rose-500 font-semibold shrink-0 whitespace-nowrap">
                                    -{currencySymbol}{data.scheduledBills.reduce((sum: number, b: any) => sum + (Number(b.amount) || 0), 0).toFixed(2)}
                                  </span>
                                </div>
                                <div className="space-y-0.5">
                                  {data.scheduledBills.map((bill: any, idx: number) => (
                                    <p key={idx} className="flex justify-between items-center gap-2 opacity-75 uppercase text-[8.5px]">
                                      <span className="truncate max-w-[95px] sm:max-w-[110px]">{bill.merchant}</span>
                                      <span className="font-semibold text-rose-500 shrink-0 whitespace-nowrap">
                                        -{currencySymbol}{Number(bill.amount).toFixed(2)}
                                      </span>
                                    </p>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  </div>
                )
              }
              return null
            }}
            cursor={{ stroke: 'var(--border)', strokeWidth: 1 }}
            position={{ x: 0, y: 0 }}
            wrapperStyle={{ pointerEvents: "none", zIndex: 40, width: "100%", height: "100%", left: 0, top: 0 }}
          />
          <Area 
            type="stepAfter" 
            dataKey={activeTab === 'liquidity' ? "actualBalance" : "actualSpend"} 
            stroke="var(--foreground)" 
            strokeWidth={2} 
            fill="url(#activeGradient)" 
            fillOpacity={1} 
            name="Active" 
            connectNulls={true}
            baseValue="dataMin"
            isAnimationActive={true}
            animationBegin={0}
            animationDuration={350}
            animationEasing="ease-out"
          />
          <Area 
            type="monotone" 
            dataKey={activeTab === 'liquidity' ? "projectionBalance" : "projectionSpend"} 
            stroke="var(--foreground)" 
            strokeOpacity={0.5} 
            strokeWidth={1.5} 
            strokeDasharray="5 5" 
            fill="url(#projectionGradient)" 
            fillOpacity={1} 
            name="Projection" 
            connectNulls={true}
            baseValue="dataMin"
            isAnimationActive={true}
            animationBegin={0}
            animationDuration={350}
            animationEasing="ease-out"
          />
          {isPro && (
            <>
              <Area 
                type="monotone" 
                dataKey={activeTab === 'liquidity' ? "optimisticBalance" : "optimisticSpend"} 
                stroke="var(--foreground)" 
                strokeOpacity={0.15} 
                strokeWidth={1.0} 
                strokeDasharray="3 3" 
                fill="none" 
                name="Optimistic Scenario" 
                connectNulls={true}
                baseValue="dataMin"
                isAnimationActive={true}
                animationBegin={0}
                animationDuration={350}
                animationEasing="ease-out"
              />
              <Area 
                type="monotone" 
                dataKey={activeTab === 'liquidity' ? "pessimisticBalance" : "pessimisticSpend"} 
                stroke="var(--foreground)" 
                strokeOpacity={0.15} 
                strokeWidth={1.0} 
                strokeDasharray="3 3" 
                fill="none" 
                name="Pessimistic Scenario" 
                connectNulls={true}
                baseValue="dataMin"
                isAnimationActive={true}
                animationBegin={0}
                animationDuration={350}
                animationEasing="ease-out"
              />
            </>
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
