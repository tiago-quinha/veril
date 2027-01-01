"use client"

import React, { startTransition, useEffect, useLayoutEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { triggerHapticImpact } from "@/lib/haptics"
import { ImpactStyle } from "@capacitor/haptics"
import { t as tr } from "@/lib/i18n"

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
 * Recessed obsidian hardware segmented control with pure CSS GPU-composited sliding pill.
 * Zero Framer Motion `layoutId` projection overhead (eliminates per-frame measureScroll /
 * applyProjectionStyles on mobile WebViews) while keeping silky 120fps sliding physics.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "sm",
  className,
  fullWidth = false,
}: SegmentedControlProps<T>) {
  const [visualValue, setVisualValue] = useState<T>(value)
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const [pill, setPill] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  })

  useEffect(() => {
    setVisualValue(value)
  }, [value])

  const measureActivePill = () => {
    const activeBtn = btnRefs.current.get(visualValue)
    if (!activeBtn) return
    const left = activeBtn.offsetLeft
    const width = activeBtn.offsetWidth
    setPill((prev) =>
      prev.left === left && prev.width === width && prev.ready
        ? prev
        : { left, width, ready: true }
    )
  }

  useLayoutEffect(() => {
    measureActivePill()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visualValue, options.length, size, fullWidth])

  const handleSelect = (nextVal: T) => {
    if (nextVal === visualValue && nextVal === value) return
    triggerHapticImpact(ImpactStyle.Light)
    // 1. Frame 0: Immediately glide the pill via pure GPU CSS transform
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
        "relative inline-flex items-center p-0.5 rounded-[8px] surface-well select-none",
        fullWidth && "w-full",
        className
      )}
    >
      {/* Pure CSS GPU-composited sliding pill (zero JS layout projection) */}
      {pill.ready && (
        <span
          aria-hidden="true"
          style={{
            transform: `translate3d(${pill.left}px, 0, 0)`,
            width: `${pill.width}px`,
          }}
          className="pointer-events-none absolute left-0 top-0.5 bottom-0.5 z-0 rounded-[6px] surface-elevated transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
        />
      )}

      {options.map((opt) => {
        const isActive = opt.value === visualValue
        const hasLabel = Boolean(opt.label && opt.label.trim().length > 0)
        return (
          <button
            key={opt.value}
            ref={(el) => {
              if (el) btnRefs.current.set(opt.value, el)
              else btnRefs.current.delete(opt.value)
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={opt.ariaLabel || tr(opt.label) || opt.value}
            onClick={() => handleSelect(opt.value)}
            className={cn(
              "relative z-10 inline-flex items-center justify-center font-mono uppercase tracking-wider transition-colors duration-200 cursor-pointer whitespace-nowrap rounded-[6px]",
              hasLabel && opt.icon ? "gap-1.5" : "",
              size === "sm"
                ? hasLabel
                  ? "min-h-[36px] px-3 py-1.5 text-[9px] font-semibold"
                  : "min-h-[36px] min-w-[36px] px-2.5 py-1.5"
                : "min-h-[38px] px-3.5 py-2 text-[10px] font-bold",
              fullWidth && "flex-1",
              isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground/80",
              !pill.ready && isActive && "surface-elevated"
            )}
          >
            {opt.icon && <span className="shrink-0 flex items-center justify-center">{opt.icon}</span>}
            {hasLabel && <span>{tr(opt.label)}</span>}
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
