"use client"

import React from "react"
import NumberFlow from "@number-flow/react"
import { cn } from "@/lib/utils"

interface CurrencyFigureProps {
  amount: number | string
  symbol?: string
  decimals?: number
  signed?: boolean
  size?: "hero" | "xl" | "lg" | "md" | "sm" | "xs"
  className?: string
  mutedDecimals?: boolean
  animate?: boolean
}

const SIZE_CLASSES: Record<NonNullable<CurrencyFigureProps["size"]>, string> = {
  hero: "text-4xl sm:text-5xl font-bold tracking-tighter",
  xl: "text-3xl sm:text-4xl font-bold tracking-tighter",
  lg: "text-2xl sm:text-3xl font-bold tracking-tight",
  md: "text-lg sm:text-xl font-semibold tracking-tight",
  sm: "text-sm font-semibold tracking-tight",
  xs: "text-xs font-medium tracking-tight",
}

const FLOW_TIMING: EffectTiming = {
  duration: 800,
  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
}

/**
 * Sculpted split-weight tabular currency renderer.
 * Supports optional NumberFlow digit-wheel rolling physics for hero & summary KPIs.
 */
export function CurrencyFigure({
  amount,
  symbol = "€",
  decimals = 2,
  signed = false,
  size = "md",
  className,
  mutedDecimals = true,
  animate = false,
}: CurrencyFigureProps) {
  const numeric = typeof amount === "string" ? parseFloat(amount) : amount
  const safeVal = Number.isFinite(numeric) ? numeric : 0
  const isNegative = safeVal < 0
  const isPositive = safeVal > 0
  const signPrefix = isNegative ? "-" : signed && isPositive ? "+" : ""

  if (animate) {
    return (
      <span
        className={cn(
          "inline-flex items-baseline leading-none num-tabular font-sans whitespace-nowrap",
          SIZE_CLASSES[size],
          className
        )}
      >
        {signPrefix && <span className="mr-[1px]">{signPrefix}</span>}
        {symbol && (
          <span className={cn("mr-[1px]", mutedDecimals && "text-[0.64em] font-medium opacity-60")}>
            {symbol}
          </span>
        )}
        <NumberFlow
          value={Math.abs(safeVal)}
          locales="en-GB"
          format={{
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          }}
          transformTiming={FLOW_TIMING}
          spinTiming={FLOW_TIMING}
          opacityTiming={{ duration: 420, easing: "ease-out" }}
          willChange
        />
      </span>
    )
  }

  const formatted = Math.abs(safeVal).toLocaleString("en-GB", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })

  const dotIdx = decimals > 0 ? formatted.lastIndexOf(".") : -1
  const intPart = dotIdx >= 0 ? formatted.slice(0, dotIdx) : formatted
  const decPart = dotIdx >= 0 ? formatted.slice(dotIdx) : ""

  return (
    <span
      className={cn(
        "inline-flex items-baseline leading-none num-tabular font-sans whitespace-nowrap",
        SIZE_CLASSES[size],
        className
      )}
    >
      {signPrefix && <span className="mr-[1px]">{signPrefix}</span>}
      {symbol && (
        <span className={cn("mr-[1px]", mutedDecimals && "text-[0.64em] font-medium opacity-60")}>
          {symbol}
        </span>
      )}
      <span>{intPart}</span>
      {decPart && (
        <span className={cn(mutedDecimals && "text-[0.58em] font-medium opacity-50")}>
          {decPart}
        </span>
      )}
    </span>
  )
}
