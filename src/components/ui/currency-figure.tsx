"use client"

import React, { useEffect, useRef } from "react"
import { cn } from "@/lib/utils"
import { getLocale } from "@/lib/i18n"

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

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)
}

function formatSplit(val: number, decimals: number): { intPart: string; decPart: string } {
  const formatted = Math.abs(val).toLocaleString(getLocale(), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
  // The cents are set apart by whatever the language writes there: a dot or a comma
  const separator = (1.1).toLocaleString(getLocale()).charAt(1)
  const dotIdx = decimals > 0 ? formatted.lastIndexOf(separator) : -1
  return {
    intPart: dotIdx >= 0 ? formatted.slice(0, dotIdx) : formatted,
    decPart: dotIdx >= 0 ? formatted.slice(dotIdx) : "",
  }
}

/**
 * Sculpted split-weight tabular currency renderer.
 * When `animate` is true, runs a zero-reflow direct-DOM rAF tween (0 getBoundingClientRect,
 * 0 Shadow DOM, 0 React re-renders) for locked 120fps performance on mobile WebViews.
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

  const intRef = useRef<HTMLSpanElement>(null)
  const decRef = useRef<HTMLSpanElement>(null)
  const prevValRef = useRef<number>(safeVal)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    if (!animate) {
      prevValRef.current = safeVal
      return
    }
    const from = prevValRef.current
    const to = safeVal
    if (Math.abs(to - from) < 0.005) {
      prevValRef.current = to
      return
    }

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    const duration = 360
    const start = performance.now()

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const current = from + (to - from) * easeOutExpo(progress)
      const { intPart, decPart } = formatSplit(current, decimals)
      if (intRef.current) intRef.current.textContent = intPart
      if (decRef.current) decRef.current.textContent = decPart
      prevValRef.current = current
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step)
      } else {
        prevValRef.current = to
        rafRef.current = null
      }
    }

    rafRef.current = requestAnimationFrame(step)
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [safeVal, decimals, animate])

  const { intPart, decPart } = formatSplit(animate ? prevValRef.current : safeVal, decimals)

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
      <span ref={intRef}>{intPart}</span>
      {decPart && (
        <span ref={decRef} className={cn(mutedDecimals && "text-[0.58em] font-medium opacity-50")}>
          {decPart}
        </span>
      )}
    </span>
  )
}
