"use client"

import React, { startTransition, useEffect, useState } from "react"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import { triggerHapticImpact } from "@/lib/haptics"
import { ImpactStyle } from "@capacitor/haptics"

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  ariaLabel?: string
  icon?: React.ReactNode
  badge?: string | number
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  layoutId: string
  size?: "sm" | "md"
  className?: string
  fullWidth?: boolean
}

/**
 * Recessed obsidian hardware segmented control with async-decoupled spring pill.
 * The pill ignites on Frame 0 at 120fps while parent heavy view switches run
 * asynchronously on the next animation frame inside React 19 `startTransition`.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  size = "sm",
  className,
  fullWidth = false,
}: SegmentedControlProps<T>) {
  const [visualValue, setVisualValue] = useState<T>(value)

  useEffect(() => {
    setVisualValue(value)
  }, [value])

  const handleSelect = (nextVal: T) => {
    if (nextVal === visualValue && nextVal === value) return
    triggerHapticImpact(ImpactStyle.Light)
    // 1. Frame 0: Immediately glide the pill on the GPU compositor
    setVisualValue(nextVal)
    // 2. Frame 1 (async): Dispatch heavy parent state transition without blocking the pill
    requestAnimationFrame(() => {
      startTransition(() => {
        onChange(nextVal)
      })
    })
  }

  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex items-center p-0.5 rounded-[8px] surface-well select-none",
        fullWidth && "w-full",
        className
      )}
    >
      {options.map((opt) => {
        const isActive = opt.value === visualValue
        const hasLabel = Boolean(opt.label && opt.label.trim().length > 0)
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={opt.ariaLabel || opt.label || opt.value}
            onClick={() => handleSelect(opt.value)}
            className={cn(
              "relative z-10 inline-flex items-center justify-center font-mono uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap rounded-[6px]",
              hasLabel && opt.icon ? "gap-1.5" : "",
              size === "sm"
                ? hasLabel
                  ? "min-h-[36px] px-3 py-1.5 text-[9px] font-semibold"
                  : "min-h-[36px] min-w-[36px] px-2.5 py-1.5"
                : "min-h-[38px] px-3.5 py-2 text-[10px] font-bold",
              fullWidth && "flex-1",
              isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground/80"
            )}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: "spring", stiffness: 260, damping: 28, mass: 0.9 }}
                className="absolute inset-0 -z-10 rounded-[6px] surface-elevated"
              />
            )}
            {opt.icon && <span className="shrink-0 flex items-center justify-center">{opt.icon}</span>}
            {hasLabel && <span>{opt.label}</span>}
            {opt.badge !== undefined && (
              <span className="text-[8px] px-1 py-0.2 rounded bg-foreground/10 text-foreground/80">
                {opt.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
