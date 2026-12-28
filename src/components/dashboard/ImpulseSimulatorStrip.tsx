"use client"

import React from "react"
import { X } from "lucide-react"
import { CurrencyFigure } from "@/components/ui/currency-figure"

interface ImpulseSimulatorStripProps {
  amount: number
  onChange: (amount: number) => void
  currencySymbol: string
  onClose: () => void
}

/**
 * Minimalist single-line inline chart scrubber ("Test purchase").
 * Lives quietly inside the chart footer while the top telemetry strip updates live.
 */
export function ImpulseSimulatorStrip({
  amount,
  onChange,
  currencySymbol,
  onClose,
}: ImpulseSimulatorStripProps) {
  return (
    <div
      data-no-swipe="true"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="w-full pt-3 mt-2 border-t border-border/40 flex items-center gap-3 touch-none"
    >
      <div className="shrink-0 flex items-baseline gap-1.5 min-w-[78px]">
        <span className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground">
          Test
        </span>
        <CurrencyFigure
          amount={amount > 0 ? -amount : 0}
          symbol={currencySymbol}
          decimals={0}
          size="xs"
          className={amount > 0 ? "text-amber-400 font-bold" : "text-foreground font-semibold"}
        />
      </div>

      <input
        type="range"
        min={0}
        max={1000}
        step={10}
        value={amount}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Test one-off purchase amount"
        className="flex-1 h-1 rounded-full appearance-none cursor-pointer bg-foreground/15 accent-amber-400"
      />

      <button
        type="button"
        onClick={onClose}
        aria-label="Close purchase test"
        className="h-7 w-7 rounded-[6px] flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-foreground/[0.06] transition-colors cursor-pointer shrink-0"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
