"use client"

import React, { useMemo } from "react"
import { cn } from "@/lib/utils"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { PrivacyValue } from "@/components/ui/privacy-value"
import type { CycleBriefing, UpcomingBillItem } from "@/lib/briefing-engine"
import { enrichMerchant } from "@/lib/merchant-enrichment"
import { t as tr, dec } from "@/lib/i18n"

interface CycleRunwayStripProps {
  briefing: CycleBriefing
  daysElapsed: number
  totalDaysInCycle: number
  startDate: Date
  upcomingBills?: UpcomingBillItem[]
  currencySymbol: string
  isCurrentCycle: boolean
  simulatedSafeDaily?: number | null
}

/**
 * Flighty × Braun Cycle Runway Instrument Strip.
 * Pairs a calm editorial daily briefing & "Safe Today" anchor with a calibrated
 * Vernier day ruler marking TODAY and upcoming recurring bill pins.
 */
export const CycleRunwayStrip = React.memo(function CycleRunwayStrip({
  briefing,
  daysElapsed,
  totalDaysInCycle,
  startDate,
  upcomingBills = [],
  currencySymbol,
  isCurrentCycle,
  simulatedSafeDaily,
}: CycleRunwayStripProps) {
  const safeTotalDays = Math.max(1, totalDaysInCycle)
  const clampedElapsed = Math.min(safeTotalDays, Math.max(1, daysElapsed))
  const progressPct = Math.min(100, Math.max(2, (clampedElapsed / safeTotalDays) * 100))

  // Map upcoming bills onto day indices along the ruler
  const billMarkers = useMemo(() => {
    const startUtc = Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate())
    const byDay = new Map<number, { merchants: string[]; total: number }>()

    for (const b of upcomingBills) {
      if (!b.date) continue
      const bDate = new Date(b.date)
      if (isNaN(bDate.getTime())) continue
      const bUtc = Date.UTC(bDate.getUTCFullYear(), bDate.getUTCMonth(), bDate.getUTCDate())
      const dayIdx = Math.round((bUtc - startUtc) / 86400000) + 1
      if (dayIdx > clampedElapsed && dayIdx <= safeTotalDays) {
        const existing = byDay.get(dayIdx) || { merchants: [], total: 0 }
        existing.merchants.push(enrichMerchant(b.merchant).displayName)
        existing.total += Math.abs(Number(b.amount) || 0)
        byDay.set(dayIdx, existing)
      }
    }

    return Array.from(byDay.entries()).map(([dayIdx, info]) => ({
      dayIdx,
      pct: Math.min(98, Math.max(2, (dayIdx / safeTotalDays) * 100)),
      label: `${info.merchants.join(", ")} (-${currencySymbol}${dec(info.total, 0)}) · Day ${dayIdx}`,
      total: info.total,
    }))
  }, [upcomingBills, startDate, clampedElapsed, safeTotalDays, currencySymbol])

  const beaconClass =
    briefing.tone === "drift"
      ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.5)]"
      : briefing.tone === "heads_up"
        ? "bg-amber-400/90"
        : briefing.tone === "clean" || briefing.tone === "fresh"
          ? "bg-foreground/90"
          : "bg-foreground/75"

  const isSimulating = simulatedSafeDaily !== null && simulatedSafeDaily !== undefined
  const activeSafeAmount = isSimulating ? simulatedSafeDaily : briefing.safeDailySpend

  return (
    <div className="rounded-[10px] surface-instrument p-4 sm:p-5 space-y-4 relative overflow-hidden">
      {/* Subtle top ambient hairline reflecting tone */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-px",
          briefing.tone === "drift" || briefing.tone === "heads_up"
            ? "bg-gradient-to-r from-transparent via-amber-400/35 to-transparent"
            : "bg-gradient-to-r from-transparent via-foreground/15 to-transparent"
        )}
      />

      {/* Row 1: Editorial Briefing + Safe Today Anchor */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-6">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2">
            <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", beaconClass)} />
            <span className="text-[9px] font-mono uppercase tracking-[0.18em] text-muted-foreground font-semibold">
              {briefing.badgeLabel}
            </span>
          </div>
          <p className="text-[13px] sm:text-sm font-medium text-foreground leading-snug">
            {briefing.headline}
          </p>
          <p className="text-[11px] text-muted-foreground leading-snug">
            {briefing.subline}
          </p>
        </div>

        {isCurrentCycle && (
          <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-1 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/50 shrink-0">
            <span className="text-[9px] font-mono uppercase tracking-[0.16em] text-muted-foreground">
              {isSimulating ? tr("What-If Safe / Day") : tr("Safe to Spend Today")}
            </span>
            <div className={cn("flex items-baseline gap-1", isSimulating && "text-amber-400")}>
              <PrivacyValue>
                <CurrencyFigure
                  amount={activeSafeAmount}
                  symbol={currencySymbol}
                  size="lg"
                  className={isSimulating ? "text-amber-400" : "text-foreground"}
                />
              </PrivacyValue>
              <span className="text-[10px] font-mono text-muted-foreground">/d</span>
            </div>
          </div>
        )}
      </div>

      {/* Row 2: Calibrated Cycle Runway Vernier Ruler */}
      <div className="space-y-2 pt-0.5">
        <div className="relative h-5 flex items-center select-none">
          {/* Recessed Ruler Track */}
          <div className="w-full h-1.5 rounded-full surface-well relative overflow-hidden">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                briefing.tone === "drift"
                  ? "bg-amber-400/80"
                  : "bg-foreground/85"
              )}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Subtle vernier quarter ticks */}
          {[25, 50, 75].map((pct) => (
            <span
              key={pct}
              aria-hidden="true"
              style={{ left: `${pct}%` }}
              className="pointer-events-none absolute top-1/2 -translate-y-1/2 h-2.5 w-px bg-foreground/15"
            />
          ))}

          {/* Upcoming Bill Pin Markers */}
          {billMarkers.map((pin) => (
            <div
              key={pin.dayIdx}
              title={tr(pin.label)}
              style={{ left: `${pin.pct}%` }}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-rose-500/85 border border-background shadow-xs cursor-help z-10"
            />
          ))}

          {/* Crisp Circular TODAY Instrument Bead (never fuses into a '+' cross on Day 1) */}
          {isCurrentCycle && (
            <div
              style={{ left: `${Math.min(98, Math.max(2.5, progressPct))}%` }}
              title={tr("Day {clampedElapsed} of {safeTotalDays}", { clampedElapsed: clampedElapsed, safeTotalDays: safeTotalDays })}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-3 w-3 rounded-full bg-foreground ring-2 ring-background shadow-[0_0_8px_rgba(255,255,255,0.5)] z-20"
            />
          )}
        </div>

        {/* Balanced 3-Point Ruler Micro-Telemetry */}
        <div className="flex items-center justify-between gap-2 text-[9px] font-mono uppercase tracking-wider text-muted-foreground">
          <span className="shrink-0">{tr("Day ")}{clampedElapsed} / {safeTotalDays}
          </span>
          {billMarkers.length > 0 ? (
            <span className="flex items-center gap-1 text-rose-400/90 truncate">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 inline-block shrink-0" />
              {billMarkers.length} {billMarkers.length === 1 ? tr("Bill") : tr("Bills")}{tr(" Ahead")}</span>
          ) : briefing.cleanDaysCount > 0 ? (
            <span className="text-foreground/70 truncate">
              {briefing.cleanDaysCount}{tr(" Clean ")}{briefing.cleanDaysCount === 1 ? tr("Day") : tr("Days")}
            </span>
          ) : null}
          {isCurrentCycle && (
            <span className="text-foreground font-semibold shrink-0">
              {briefing.daysRemaining}{tr("d to Payday")}</span>
          )}
        </div>
      </div>
    </div>
  )
})
