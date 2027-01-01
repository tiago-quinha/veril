"use client"

import { cn } from "@/lib/utils"
import { getLocale } from "@/lib/i18n"

interface NumberTickerProps {
  value: number
  className?: string
  decimalPlaces?: number
  prefix?: string
  suffix?: string
  splitDecimals?: boolean
}

/**
 * High-performance tabular figure renderer.
 * Eliminates per-digit AnimatePresence popLayout GPU layer explosions (80-100+ layers),
 * rendering razor-sharp lining tabular numerals with optional split-weight decimals.
 */
export function NumberTicker({
  value,
  className,
  decimalPlaces = 2,
  prefix = "",
  suffix = "",
  splitDecimals = true,
}: NumberTickerProps) {
  const numValue = Number(value)
  const safeVal = Number.isFinite(numValue) ? numValue : 0
  const isNegative = safeVal < 0
  const absFormatted = Math.abs(safeVal).toLocaleString(getLocale(), {
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  })

  const dotIdx = decimalPlaces > 0 ? absFormatted.lastIndexOf(".") : -1
  const intPart = dotIdx >= 0 ? absFormatted.slice(0, dotIdx) : absFormatted
  const decPart = dotIdx >= 0 ? absFormatted.slice(dotIdx) : ""

  return (
    <span className={cn("inline-flex items-baseline leading-none tabular-nums tracking-tight", className)}>
      {isNegative && <span className="mr-0.5">-</span>}
      {prefix && (
        <span className={cn("mr-0.5", splitDecimals && "text-[0.62em] font-medium opacity-65")}>
          {prefix}
        </span>
      )}
      <span>{intPart}</span>
      {decPart && (
        <span className={cn(splitDecimals && "text-[0.58em] font-medium opacity-55")}>
          {decPart}
        </span>
      )}
      {suffix && (
        <span className={cn("ml-0.5", splitDecimals && "text-[0.6em] font-medium opacity-65")}>
          {suffix}
        </span>
      )}
    </span>
  )
}
